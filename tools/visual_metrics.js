/* QA-08. Test-only RGBA comparison. No edge masks, resizing or app dependencies. */
(function (root) {
    'use strict';
    const BUDGET = Object.freeze({ meanAbsolute: 0.25, noiseThreshold: 8, significantRatio: 0.001, alphaPixels: 0 });

    function measure(a, b, width, height, noiseThreshold = BUDGET.noiseThreshold) {
        if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
            a.length !== width * height * 4 || b.length !== a.length ||
            !Number.isFinite(noiseThreshold) || noiseThreshold < 0 || noiseThreshold > 255)
            throw Error('RGBA dimensions or noise threshold invalid');
        let changed = 0, significantPixels = 0, alphaPixels = 0, peak = 0, total = 0;
        let x0 = width, y0 = height, x1 = -1, y1 = -1;
        for (let i = 0; i < a.length; i += 4) {
            const r = Math.abs(a[i] - b[i]), g = Math.abs(a[i + 1] - b[i + 1]);
            const blue = Math.abs(a[i + 2] - b[i + 2]), alpha = Math.abs(a[i + 3] - b[i + 3]);
            const rgb = Math.max(r, g, blue), delta = Math.max(rgb, alpha);
            total += r + g + blue;
            peak = Math.max(peak, delta);
            if (alpha) alphaPixels++;
            if (rgb > noiseThreshold) significantPixels++;
            if (delta) {
                changed++;
                const pixel = i / 4, x = pixel % width, y = Math.floor(pixel / width);
                x0 = Math.min(x0, x); x1 = Math.max(x1, x);
                y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
        }
        return { changed, peak, meanAbsolute: total / (width * height * 3), significantPixels,
            significantRatio: significantPixels / (width * height), alphaPixels,
            area: changed ? [x0, y0, x1, y1] : null };
    }

    function accepts(metrics, budget = BUDGET) {
        return ['meanAbsolute', 'significantRatio', 'alphaPixels'].every(key =>
            Number.isFinite(metrics[key]) && Number.isFinite(budget[key]) &&
            metrics[key] >= 0 && budget[key] >= 0 && metrics[key] <= budget[key]);
    }

    const api = { BUDGET, measure, accepts };
    root.PulseVisualQA = api;
    if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
