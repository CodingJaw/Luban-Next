// A single saved percentage is the source of truth. Firmware accepts whole-percent values.
export function percentToRpm(percent, maxRpm) {
    return Math.round(percent * maxRpm / 100);
}

export function rpmToPercent(rpm, maxRpm) {
    return Math.max(0, Math.min(100, Math.round(rpm * 100 / maxRpm)));
}

// Power metadata describes the requested speed of the current CNC section,
// not measured RPM or a machine-side spindle interlock.
export function getCncSpindleMetadata(config, maxPowerNumber = 255) {
    const power = config.penPlotter === true || config.spindleEnabled === false ? 0 : (config.spindleSpeed ?? 100);
    if (!Number.isFinite(power) || power < 0 || power > 100) {
        throw new Error('CNC spindle speed must be between 0 and 100 percent.');
    }
    return { power, maxPower: power / 100 * maxPowerNumber };
}

// Spindle-off jobs currently use only flat vector toolpaths.
export function validateCncSpindleOffToolpaths(toolPaths) {
    for (const { gcodeConfig, materials, type } of toolPaths) {
        if (getCncSpindleMetadata(gcodeConfig || {}).power !== 0) {
            throw new Error('Do not combine spindle-on and spindle-off toolpaths in one job.');
        }
        if (materials?.isRotate || type !== 'vector' || !['path', 'outline', 'pocket'].includes(gcodeConfig?.pathType)) {
            throw new Error('Spindle-off jobs require flat vector toolpaths: On the Path, Outline or Fill.');
        }
    }
}
