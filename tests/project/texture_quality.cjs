'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../../src/texture-quality.js');

function context({ extensionName = 'EXT_texture_filter_anisotropic', maximum = 16 } = {}) {
    const calls = [], values = new Map(), bindings = new Map();
    let generation = 1, isLost = false;
    const extension = { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff, TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe };
    const gl = {
        TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513,
        TEXTURE_BINDING_2D: 0x8069, TEXTURE_BINDING_CUBE_MAP: 0x8514,
        ACTIVE_TEXTURE: 0x84e0, TEXTURE0: 0x84c0,
        active: 0x84c3,
        isContextLost: () => isLost,
        getExtension(name) {
            calls.push(['extension', name]);
            return name === extensionName ? extension : null;
        },
        getParameter(name) {
            if (name === extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT) return maximum;
            if (name === gl.ACTIVE_TEXTURE) return gl.active;
            const target = name === gl.TEXTURE_BINDING_2D ? gl.TEXTURE_2D : gl.TEXTURE_CUBE_MAP;
            return bindings.get(gl.active + '/' + target) || null;
        },
        isTexture(texture) { return texture?.owner === gl && texture.generation === generation && !texture.deleted; },
        bindTexture(target, texture) {
            calls.push(['bind', gl.active, target, texture]);
            bindings.set(gl.active + '/' + target, texture);
        },
        texParameterf(target, name, value) {
            const texture = bindings.get(gl.active + '/' + target);
            assert.ok(gl.isTexture(texture));
            assert.equal(name, extension.TEXTURE_MAX_ANISOTROPY_EXT);
            assert.ok(value >= 1 && value <= maximum);
            calls.push(['filter', gl.active, texture, value]);
            values.set(texture, value);
        },
        activeTexture(value) { calls.push(['active', value]); gl.active = value; },
        // Accidental data, mipmap or filter changes make this test fail immediately.
        texImage2D() { assert.fail('No texture upload in the quality helper'); },
        generateMipmap() { assert.fail('The loader owns its mipmap budget'); },
        texParameteri() { assert.fail('Existing min/mag/wrap settings stay with the loader'); },
        deleteTexture() { assert.fail('The caller owns texture lifetime'); },
        getError() { assert.fail('Do not consume caller errors'); },
    };
    return {
        gl, calls, values, bindings, extension,
        texture: () => ({ owner: gl, generation }),
        lose() { isLost = true; },
        restore(limit = 2) { isLost = false; generation++; maximum = limit; bindings.clear(); },
    };
}

test('Capabilities query standard and prefixed extensions without changing bindings', () => {
    for (const name of ['EXT_texture_filter_anisotropic', 'MOZ_EXT_texture_filter_anisotropic',
        'WEBKIT_EXT_texture_filter_anisotropic']) {
        const c = context({ extensionName: name, maximum: 8 });
        const capability = Q.capabilities(c.gl);
        assert.equal(capability.extensionName, name);
        assert.equal(capability.extension, c.extension);
        assert.equal(capability.maxAnisotropy, 8);
        assert.equal(capability.supported, true);
        assert.ok(c.calls.every(call => call[0] === 'extension'));
        assert.equal(c.gl.active, c.gl.TEXTURE0 + 3);
    }
});

test('Unavailable, lost and malformed capability queries use an unenhanced fallback', () => {
    assert.equal(Q.capabilities(null).supported, false);
    for (const maximum of [0, -4, NaN, Infinity, '16', undefined]) {
        const c = context({ maximum });
        if (maximum === undefined) c.gl.getParameter = () => undefined;
        assert.equal(Q.capabilities(c.gl).supported, false);
        assert.equal(Q.capabilities(c.gl).maxAnisotropy, 1);
    }
    const missing = context({ extensionName: 'not-an-extension' });
    assert.equal(Q.capabilities(missing.gl).supported, false);
    const denied = context();
    denied.gl.getExtension = () => { throw Error('driver unavailable'); };
    assert.equal(Q.capabilities(denied.gl).supported, false);
    const lost = context();
    lost.lose();
    assert.equal(Q.capabilities(lost.gl).supported, false);
    assert.deepEqual(lost.calls, []);
});

test('Mobile, quality and pressure tiers select bounded policies without driver or user data', () => {
    for (const [options, expected] of [
        [{ quality: 0 }, 1], [{ quality: .75 }, 1], [{ quality: NaN }, 1],
        [{ quality: 1 }, 4], [{ quality: 1, mobile: true }, 2],
        [{ quality: 1.5 }, 8], [{ quality: 2, mobile: true }, 4],
        [{ quality: 2, tier: 1 }, 2], [{ quality: 2, mobile: true, tier: 1 }, 2],
        [{ quality: 2, tier: 2 }, 1], [{ quality: 2, tier: 10 }, 1],
    ]) {
        const before = structuredClone(options);
        assert.equal(Q.budget(options), expected);
        assert.deepEqual(options, before);
    }
    const capability = { supported: true, maxAnisotropy: 6 };
    assert.equal(Q.level(capability, 8), 4);
    assert.equal(Q.level({ supported: true, maxAnisotropy: 3 }, 8), 2);
    for (const request of [0, -1, NaN, Infinity, undefined, '8']) assert.equal(Q.level(capability, request), 1);
    assert.equal(Q.level({ supported: false, maxAnisotropy: 16 }, 8), 1);
});

test('Applying or lowering enhancement preserves the caller unit and both target bindings', () => {
    const c = context(), gl = c.gl;
    const previous = c.texture(), cube = c.texture(), target = c.texture();
    gl.bindTexture(gl.TEXTURE_2D, previous);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
    c.calls.length = 0;
    assert.equal(Q.apply(gl, target, gl.TEXTURE_2D, 8), 8);
    assert.equal(c.values.get(target), 8);
    assert.equal(Q.apply(gl, target, gl.TEXTURE_2D, 1), 1);
    assert.equal(c.values.get(target), 1);
    assert.equal(gl.getParameter(gl.TEXTURE_BINDING_2D), previous);
    assert.equal(gl.getParameter(gl.TEXTURE_BINDING_CUBE_MAP), cube);
    assert.equal(gl.active, gl.TEXTURE0 + 3);
    assert.ok(!c.calls.some(call => call[0] === 'active'));
    const enhancement = c.calls.filter(call => call[0] === 'filter');
    assert.deepEqual(enhancement.map(call => call[3]), [8, 1]);
    const cubeTarget = c.texture();
    assert.equal(Q.apply(gl, cubeTarget, gl.TEXTURE_CUBE_MAP, 4), 4);
    assert.equal(gl.getParameter(gl.TEXTURE_BINDING_CUBE_MAP), cube);
    assert.equal(gl.getParameter(gl.TEXTURE_BINDING_2D), previous);
});

test('An already bound texture needs no rebind and an upload-side failure restores the old binding', () => {
    const c = context(), gl = c.gl, target = c.texture();
    gl.bindTexture(gl.TEXTURE_2D, target);
    c.calls.length = 0;
    assert.equal(Q.apply(gl, target, gl.TEXTURE_2D, 4), 4);
    assert.ok(!c.calls.some(call => call[0] === 'bind'));
    const previous = c.texture();
    gl.bindTexture(gl.TEXTURE_2D, previous);
    gl.texParameterf = () => { throw Error('Optional filtering failed'); };
    assert.equal(Q.apply(gl, target, gl.TEXTURE_2D, 8), 1);
    assert.equal(gl.getParameter(gl.TEXTURE_BINDING_2D), previous);
});

test('Textures from another context, deleted resources and unsupported targets are not touched', () => {
    const c = context(), other = context(), target = c.texture();
    const deleted = c.texture(); deleted.deleted = true;
    for (const [texture, type] of [[other.texture(), c.gl.TEXTURE_2D], [deleted, c.gl.TEXTURE_2D],
        [null, c.gl.TEXTURE_2D], [target, 0x806f]]) {
        assert.equal(Q.apply(c.gl, texture, type, 8), 1);
    }
    assert.deepEqual(c.calls, []);
    const missing = context({ extensionName: 'absent' });
    assert.equal(Q.apply(missing.gl, missing.texture(), missing.gl.TEXTURE_2D, 8), 1);
    assert.ok(!missing.calls.some(call => call[0] === 'bind' || call[0] === 'filter'));
});

test('A restored context rejects the old texture and re-queries its new hardware limit', () => {
    const c = context(), gl = c.gl, old = c.texture();
    assert.equal(Q.apply(gl, old, gl.TEXTURE_2D, 8), 8);
    c.lose();
    const before = c.calls.length;
    assert.equal(Q.apply(gl, old, gl.TEXTURE_2D, 8), 1);
    assert.equal(c.calls.length, before);
    c.restore(2);
    assert.equal(Q.apply(gl, old, gl.TEXTURE_2D, 8), 1);
    const current = c.texture();
    assert.equal(Q.apply(gl, current, gl.TEXTURE_2D, 8), 2);
    assert.equal(c.values.get(current), 2);
    assert.equal(c.calls.filter(call => call[0] === 'extension').length, 2);
    assert.equal(gl.getParameter(gl.TEXTURE_BINDING_2D), null);
});

test('Context loss during detection or the parameter call returns the fallback without more binding work', () => {
    const detecting = context(), read = detecting.gl.getParameter;
    detecting.gl.getParameter = name => {
        const result = read(name);
        if (name === detecting.extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT) detecting.lose();
        return result;
    };
    assert.equal(Q.apply(detecting.gl, detecting.texture(), detecting.gl.TEXTURE_2D, 8), 1);
    assert.ok(!detecting.calls.some(call => call[0] === 'bind' || call[0] === 'filter'));
    const uploading = context(), parameter = uploading.gl.texParameterf;
    uploading.gl.texParameterf = (...args) => { parameter(...args); uploading.lose(); };
    assert.equal(Q.apply(uploading.gl, uploading.texture(), uploading.gl.TEXTURE_2D, 8), 1);
    assert.equal(uploading.calls.filter(call => call[0] === 'bind').length, 1);
});
