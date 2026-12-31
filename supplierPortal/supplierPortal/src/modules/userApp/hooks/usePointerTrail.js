import { useEffect, useRef } from 'react';

export function usePointerTrail({ active = true, colorToken = '--homeGlyphColor' } = {}) {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!active || !canvas) return undefined;
        const surface = canvas.parentElement;
        const context = canvas.getContext('2d');
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (!context) return undefined;

        let width = 0;
        let height = 0;
        let frame = 0;
        let points = [];
        let previousPoint = null;
        const spacingX = 15;
        const spacingY = 20;

        const resize = () => {
            const bounds = surface.getBoundingClientRect();
            const scale = Math.min(window.devicePixelRatio || 1, 2);
            width = bounds.width;
            height = bounds.height;
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            context.setTransform(scale, 0, 0, scale, 0, 0);
        };

        const draw = (now) => {
            frame = 0;
            context.clearRect(0, 0, width, height);
            points = points.filter((point) => now - point.time < 1100);
            if (!points.length) return;

            const cells = new Map();
            points.forEach((point) => {
                const age = (now - point.time) / 1100;
                const radius = point.radius * (1 - age * 0.3);
                const minX = Math.max(0, Math.floor((point.x - radius) / spacingX));
                const maxX = Math.min(Math.ceil(width / spacingX), Math.ceil((point.x + radius) / spacingX));
                const minY = Math.max(0, Math.floor((point.y - radius) / spacingY));
                const maxY = Math.min(Math.ceil(height / spacingY), Math.ceil((point.y + radius) / spacingY));
                for (let row = minY; row <= maxY; row += 1) {
                    for (let column = minX; column <= maxX; column += 1) {
                        const distance = Math.hypot(column * spacingX - point.x, row * spacingY - point.y);
                        const strength = Math.max(0, 1 - distance / radius) * (1 - age);
                        const key = `${column},${row}`;
                        if (strength > (cells.get(key)?.strength || 0)) {
                            cells.set(key, { column, row, strength, direction: point.direction });
                        }
                    }
                }
            });

            context.font = '14px monospace';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillStyle = getComputedStyle(surface).getPropertyValue(colorToken).trim();
            cells.forEach(({ column, row, strength, direction }) => {
                if (strength < 0.05) return;
                context.globalAlpha = Math.min(0.85, strength * 1.5);
                context.fillText(strength > 0.5 ? direction : '–', column * spacingX, row * spacingY);
            });
            context.globalAlpha = 1;
            frame = window.requestAnimationFrame(draw);
        };

        const onPointerMove = (event) => {
            if (reducedMotion.matches) return;
            const bounds = surface.getBoundingClientRect();
            const x = event.clientX - bounds.left;
            const y = event.clientY - bounds.top;
            const distance = previousPoint ? Math.hypot(x - previousPoint.x, y - previousPoint.y) : 0;
            const steps = Math.min(12, Math.max(1, Math.ceil(distance / 24)));
            const direction = previousPoint && x < previousPoint.x ? '‹' : '›';
            const pressure = event.pressure > 0 ? event.pressure : 0.35;
            const now = performance.now();
            for (let step = 1; step <= steps; step += 1) {
                const progress = step / steps;
                points.push({
                    x: previousPoint ? previousPoint.x + (x - previousPoint.x) * progress : x,
                    y: previousPoint ? previousPoint.y + (y - previousPoint.y) * progress : y,
                    radius: 70 + pressure * 65 + Math.min(distance, 100) * 0.35,
                    direction,
                    time: now,
                });
            }
            points = points.slice(-80);
            previousPoint = { x, y };
            if (!frame) frame = window.requestAnimationFrame(draw);
        };

        const resetPointer = () => { previousPoint = null; };
        const onMotionChange = () => {
            if (reducedMotion.matches) {
                points = [];
                window.cancelAnimationFrame(frame);
                frame = 0;
                context.clearRect(0, 0, width, height);
            }
        };
        const observer = new ResizeObserver(resize);
        observer.observe(surface);
        resize();
        surface.addEventListener('pointermove', onPointerMove);
        surface.addEventListener('pointerleave', resetPointer);
        reducedMotion.addEventListener('change', onMotionChange);
        return () => {
            observer.disconnect();
            surface.removeEventListener('pointermove', onPointerMove);
            surface.removeEventListener('pointerleave', resetPointer);
            reducedMotion.removeEventListener('change', onMotionChange);
            window.cancelAnimationFrame(frame);
            context.clearRect(0, 0, width, height);
        };
    }, [active, colorToken]);

    return canvasRef;
}
