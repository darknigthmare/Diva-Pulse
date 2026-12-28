/* ARC-01. Application extensions run in installation order, outermost last.
 * A layer can replace positional arguments it understands. Remaining arguments
 * (including future options) and the original receiver survive the call. */
(function (root) {
    'use strict';

    function forTarget(target) {
        return function wrap(name, extension) {
            if (typeof target[name] !== 'function' || typeof extension !== 'function') {
                throw new TypeError('Extension de méthode invalide · ' + name);
            }
            const previous = target[name].bind(target);
            target[name] = (...args) => {
                // Capture per invocation. Several async calls can be in flight.
                const next = (...prefix) => {
                    if (!prefix.length) return previous(...args);
                    if (prefix.length < args.length) prefix.push(...args.slice(prefix.length));
                    return previous(...prefix);
                };
                return extension.call(target, next, ...args);
            };
        };
    }

    root.PulseExtensions = { forTarget };
    if (typeof module !== 'undefined') module.exports = root.PulseExtensions;
})(globalThis);
