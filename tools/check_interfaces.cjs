/* ARC-01/03. Inspect the scripts actually included in the offline document.
 * No application code is executed, including third-party user input. */
'use strict';

const { readFileSync, readdirSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { parse } = require('acorn');
const { createHash } = require('node:crypto');

const root = resolve(__dirname, '..');

function loadSources(dir = root) {
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    const sources = readdirSync(join(dir, 'src'))
        .filter((file) => file.endsWith('.js') && file !== 'offline-worker.js')
        .map((file) => ({ file, path: join('src', file) }));
    const vendor = JSON.parse(readFileSync(join(dir, 'vendor/three-source.json'), 'utf8'));
    const library = readFileSync(join(dir, vendor.runtime), 'utf8');
    if (
        vendor.version !== '0.188.0' ||
        createHash('sha256').update(library).digest('hex') !== vendor.runtimeSha256
    )
        throw Error('Bibliothèque Three.js différente de la révision examinée.');
    sources.push({ file: vendor.runtime, path: vendor.runtime });
    return sources
        .map(({ file, path }) => {
            const code = readFileSync(join(dir, path), 'utf8');
            const embedded = code.replaceAll('</script', '<\\/script');
            const offset = html.indexOf(embedded);
            const opening = html.lastIndexOf('<script', offset);
            if (
                !code.trim() ||
                offset === -1 ||
                html.lastIndexOf(embedded) !== offset ||
                opening < 0 ||
                opening < html.lastIndexOf('</script', offset)
            )
                throw Error(
                    'src/' + file + ' doit apparaître une fois dans les scripts. Relancer python3 build.py.'
                );
            return { file, code, offset };
        })
        .sort((a, b) => a.offset - b.offset);
}

function walk(node, visit, stack = []) {
    if (!node?.type) return;
    visit(node, stack);
    stack.push(node);
    for (const child of Object.values(node)) {
        if (Array.isArray(child)) {
            for (const elem of child) walk(elem, visit, stack);
        } else if (child?.type) walk(child, visit, stack);
    }
    stack.pop();
}

function pathOf(node) {
    if (node?.type === 'Identifier') return node.name;
    if (node?.type === 'ThisExpression') return 'this';
    if (node?.type === 'ChainExpression') return pathOf(node.expression);
    if (node?.type !== 'MemberExpression') return '';
    const prop = node.computed ? node.property.value : node.property.name;
    return pathOf(node.object) + '.' + (prop ?? '*');
}

function namesOf(node, stack) {
    if (node?.type === 'Literal' && typeof node.value === 'string') return [node.value];
    if (node?.type === 'Identifier') {
        for (const parent of stack.toReversed()) {
            if (
                parent.type === 'ForOfStatement' &&
                parent.left.declarations?.[0]?.id.name === node.name &&
                parent.right.type === 'ArrayExpression' &&
                parent.right.elements.every((e) => typeof e?.value === 'string')
            ) {
                return parent.right.elements.map((e) => e.value);
            }
        }
    }
    return [];
}

function at(file, node) {
    return { file, line: node.loc.start.line, pos: node.start };
}

function isImmediate(stack) {
    return stack.every(
        (parent, i) =>
            !['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(parent.type) ||
            (stack[i - 1]?.type === 'CallExpression' && stack[i - 1].callee === parent)
    );
}

function scan({ file, code }) {
    let tree;
    try {
        tree = parse(code, { sourceType: 'script', ecmaVersion: 2024, locations: true });
    } catch (cause) {
        throw Error(file + ' · ' + cause.message, { cause });
    }
    const result = {
        file,
        providers: [],
        reads: [],
        classes: [],
        calls: [],
        methods: [],
        extensions: [],
        installs: [],
        errors: [],
    };
    const bindings = new Map();
    const relay = 'globalThis.PulseExtensions.forTarget';
    const receiver = (arg) =>
        ({ app: 'App', ed: 'Editor', audio: 'AudioTransport', engine: 'JudgeEngine' })[pathOf(arg)];
    // A named installer can be declared before its relay (e.g. the live HUD).
    const declarations = new Set();
    walk(tree, (node) => {
        if (node.type === 'FunctionDeclaration') declarations.add(node.id.name);
        if (
            node.type === 'VariableDeclarator' &&
            node.init?.type === 'CallExpression' &&
            pathOf(node.init.callee) === relay
        )
            bindings.set(node.id.name, receiver(node.init.arguments[0]));
    });
    walk(tree, (node, stack) => {
        const parent = stack.at(-1),
            loc = at(file, node);
        const error = (message) => result.errors.push({ ...loc, message });
        if (node.type === 'ClassDeclaration') {
            const methods = node.body.body
                .filter((x) => x.type === 'MethodDefinition' && !x.static && x.key.type === 'Identifier')
                .map((x) => ({
                    name: x.key.name,
                    count: x.value.params.length,
                    async: x.value.async,
                    ...at(file, x),
                }));
            result.classes.push({ name: node.id.name, methods, ...loc });
        }
        const path = pathOf(node);
        if (
            node.type === 'VariableDeclarator' &&
            /^Pulse[A-Z]\w+$/.test(node.id?.name || '') &&
            stack.length === 2 &&
            stack[0].type === 'Program'
        )
            result.providers.push({ name: node.id.name, ...loc });
        if (node.type === 'MemberExpression' && /^(root|globalThis|window|self)\.Pulse\w+$/.test(path)) {
            const name = path.split('.')[1];
            if (parent.type === 'AssignmentExpression' && parent.left === node) {
                // A CommonJS fallback such as root.PulseHouse ||= require(...) is not a browser export.
                if (parent.operator === '=') result.providers.push({ name, ...loc });
            } else result.reads.push({ name, immediate: isImmediate(stack), ...loc });
        }
        if (
            node.type === 'Identifier' &&
            /^Pulse[A-Z]\w+$/.test(path) &&
            !(parent.type === 'VariableDeclarator' && parent.id === node) &&
            !(parent.type === 'MemberExpression' && node === parent.property && !parent.computed) &&
            !(parent.type === 'Property' && parent.key === node && !parent.computed)
        ) {
            result.reads.push({ name: path, immediate: isImmediate(stack), ...loc });
        }
        if (node.type === 'AssignmentExpression') {
            const dest = pathOf(node.left);
            if (/^((app|this)\.store|Store\.prototype)\.[^.]+$/.test(dest))
                error('Remplacement direct du service ' + dest);
            if (
                /^app\.\w+$/.test(dest) &&
                (['FunctionExpression', 'ArrowFunctionExpression'].includes(node.right.type) ||
                    declarations.has(node.right.name))
            ) {
                result.methods.push({ name: dest.split('.')[1], ...loc });
            }
        }
        if (node.type !== 'CallExpression') return;
        const callee = pathOf(node.callee);
        if (/^(app|this)\.store\.\w+$/.test(callee))
            result.calls.push({ ...loc, name: callee.split('.')[2] });
        if (
            ['Object.assign', 'Object.defineProperty', 'Object.defineProperties'].includes(callee) &&
            ['app.store', 'this.store', 'Store.prototype'].includes(pathOf(node.arguments[0]))
        )
            error('Remplacement direct du service ' + callee);
        if (callee === relay) {
            const target = receiver(node.arguments[0]);
            if (!target) error('Destinataire du relais inconnu');
            if (
                parent.type !== 'VariableDeclarator' &&
                (parent.type !== 'CallExpression' || parent.callee !== node)
            )
                error('Appel de relais sans méthode');
            return;
        }
        if (
            file === 'app.js' &&
            /^root\.Pulse\w+(\.install)?$/.test(callee) &&
            pathOf(node.arguments[0]) === 'app'
        )
            result.installs.push({ name: callee.split('.')[1], ...loc });
        const target =
            node.callee.type === 'CallExpression' && pathOf(node.callee.callee) === relay
                ? receiver(node.callee.arguments[0])
                : bindings.get(callee);
        if (!target) return;
        const names = namesOf(node.arguments[0], stack);
        const extension = node.arguments[1];
        if (
            !names.length ||
            !['FunctionExpression', 'ArrowFunctionExpression'].includes(extension?.type) ||
            !extension.params.length
        )
            error('Nom ou fonction du relais impossible à vérifier');
        for (const name of names) result.extensions.push({ target, name, ...loc });
    });
    return result;
}

// The options parameter of atomic is deliberately part of the public
// signature. Replacing it with a narrower method used to drop deletions.
const storageContract = {
    open: [0, true],
    get: [2, true],
    all: [1, true],
    put: [2, true],
    del: [2, true],
    atomic: [2, true],
    committed: [2, false],
    watch: [1, false],
    useSongPolicy: [1, false],
};

function verify(files) {
    const providers = new Map(),
        classes = new Map(),
        installs = new Map(),
        errors = [];
    const error = (loc, message) => errors.push(loc.file + ':' + loc.line + ' · ' + message);
    const order = new Map(files.map((entry, i) => [entry.file, i]));
    for (const entry of files) {
        for (const issue of entry.errors) error(issue, issue.message);
        for (const item of entry.providers) {
            const name = item.name;
            const prev = providers.get(name);
            if (prev) {
                // EditorV3 extends the same exported base class after editor.js.
                if (name === 'PulseEditor' && prev.file === 'editor.js' && entry.file === 'editor-v3.js')
                    continue;
                error(item, name + ' déjà défini par ' + prev.file);
            } else providers.set(name, item);
        }
        for (const item of entry.classes) {
            if (['App', 'Editor', 'AudioTransport', 'JudgeEngine', 'Store'].includes(item.name)) {
                if (classes.has(item.name)) error(item, 'Classe en double ' + item.name);
                classes.set(item.name, item.methods);
            }
        }
    }

    for (const { installs: targets, reads } of files) {
        for (const item of reads) {
            const provider = providers.get(item.name);
            if (!provider) error(item, 'Module introuvable ' + item.name);
            else if (item.immediate && order.get(provider.file) > order.get(item.file))
                error(item, item.name + ' lu avant ' + provider.file);
        }
        for (const item of targets) {
            if (installs.has(item.name)) error(item, 'Installation en double ' + item.name);
            installs.set(item.name, item);
        }
    }

    const store = classes.get('Store') ?? [];
    for (const call of files.flatMap((f) => f.calls)) {
        if (!store.some((m) => m.name === call.name))
            error(call, 'Opération Store.' + call.name + ' inconnue');
    }
    for (const [name, [count, async]] of Object.entries(storageContract)) {
        const method = store.find((m) => m.name === name);
        if (!method || method.count !== count || method.async !== async)
            error(
                method ?? { file: 'services.js', line: 1 },
                'Contrat Store.' + name + ' absent ou incompatible'
            );
    }

    // Module order and extension installation order differ. app.js composes
    // installers only after all script elements have been evaluated.
    const rank = new Map();
    for (const [name, call] of installs) {
        const provider = providers.get(name);
        if (provider) rank.set(provider.file, call.pos);
    }
    const before = (a, b) => (a.file === b.file ? a.pos < b.pos : rank.get(a.file) < rank.get(b.file));
    const methods = files.flatMap((f) => f.methods);
    const extensions = files.flatMap((f) => f.extensions);
    const counts = {};
    for (const item of extensions) {
        const { target, name } = item;
        const base = classes.get(target)?.some((m) => m.name === name);
        const installed = target === 'App' && methods.some((m) => m.name === name && before(m, item));
        if (!base && !installed) error(item, 'Méthode absente ou installée trop tard ' + target + '.' + name);
        if (!rank.has(item.file)) error(item, 'Aucun installateur pour ' + target + '.' + name);
        counts[target] = (counts[target] ?? 0) + 1;
    }
    if (!installs.has('PulseSongTransactions')) errors.push('app.js · Politique de sauvegarde absente');
    if (!extensions.length) errors.push('app.js · Aucun relais de commande installé');
    if (errors.length) throw Error([...new Set(errors)].join('\n'));
    return { modules: files.length, exports: providers.size, installers: installs.size, extensions: counts };
}

if (require.main === module) {
    try {
        console.log('Contrats vérifiés', verify(loadSources().map(scan)));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
module.exports = { loadSources, scan, verify };
