/* Texture sampling only. Uploads, mipmaps, dimensions and source bytes stay with the loader.
 * WebGL extension spec: KhronosGroup/WebGL, EXT_texture_filter_anisotropic. */
(function (root) {
    'use strict';
    const names = [
        'EXT_texture_filter_anisotropic',
        'MOZ_EXT_texture_filter_anisotropic',
        'WEBKIT_EXT_texture_filter_anisotropic',
    ];
    const unavailable = () => ({ supported: false, maxAnisotropy: 1, extensionName: null, extension: null });
    const lost = gl => !gl || (typeof gl.isContextLost === 'function' && gl.isContextLost());

    function capabilities(gl) {
        try {
            if (lost(gl) || typeof gl.getExtension !== 'function') return unavailable();
            // Reacquire on every upload. A restored WebGL context needs fresh extension authority.
            for (const name of names) {
                const extension = gl.getExtension(name);
                if (!extension) continue;
                if (!Number.isInteger(extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT) ||
                    !Number.isInteger(extension.TEXTURE_MAX_ANISOTROPY_EXT)) continue;
                const maxAnisotropy = gl.getParameter(extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
                if (lost(gl)) return unavailable();
                if (Number.isFinite(maxAnisotropy) && maxAnisotropy >= 1)
                    return { supported: true, maxAnisotropy, extensionName: name, extension };
            }
        } catch { /* Optional filtering must not cancel an otherwise valid model import. */ }
        return unavailable();
    }

    function budget({ quality = 1, mobile = false, tier = 0 } = {}) {
        if (!Number.isFinite(quality) || quality < 1 || tier >= 2) return 1;
        const high = quality >= 1.5;
        const maximum = mobile ? (high ? 4 : 2) : (high ? 8 : 4);
        return tier >= 1 ? Math.min(2, maximum) : maximum;
    }

    function level(capability, maxQuality = 1) {
        if (!capability?.supported || !Number.isFinite(capability.maxAnisotropy) ||
            !Number.isFinite(maxQuality)) return 1;
        const ceiling = Math.min(capability.maxAnisotropy, maxQuality);
        return [8, 4, 2, 1].find(value => value <= ceiling) || 1;
    }

    // The texture must be initialized in this context with the supplied target.
    function apply(gl, texture, target = gl?.TEXTURE_2D, maxQuality = 1) {
        let previous, binding, captured = false;
        try {
            if (lost(gl) || !texture || !gl.isTexture(texture)) return 1;
            if (target === gl.TEXTURE_2D) binding = gl.TEXTURE_BINDING_2D;
            else if (target === gl.TEXTURE_CUBE_MAP) binding = gl.TEXTURE_BINDING_CUBE_MAP;
            else return 1;
            const capability = capabilities(gl);
            if (!capability.supported || lost(gl)) return 1;
            const selected = level(capability, maxQuality);
            previous = gl.getParameter(binding);
            captured = true;
            // Keep the caller's active texture unit. No resource is created, uploaded or deleted here.
            if (previous !== texture) gl.bindTexture(target, texture);
            gl.texParameterf(target, capability.extension.TEXTURE_MAX_ANISOTROPY_EXT, selected);
            if (lost(gl)) return 1;
            // Setting 1 also clears an earlier enhancement when the quality budget falls.
            return selected;
        } catch {
            return 1;
        } finally {
            if (captured && previous !== texture) {
                try {
                    if (!lost(gl)) gl.bindTexture(target, previous);
                } catch { /* A context lost during upload no longer has a binding to restore. */ }
            }
        }
    }

    const api = { capabilities, budget, level, apply };
    root.PulseTextureQuality = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
