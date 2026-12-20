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

// Spindle-off jobs use the existing flat or cylindrical vector geometry.
export function validateCncSpindleOffToolpaths(toolPaths) {
    const isRotate = Boolean(toolPaths[0]?.materials?.isRotate);
    const diameter = Number(toolPaths[0]?.materials?.diameter);
    for (const { gcodeConfig, materials, type } of toolPaths) {
        if (getCncSpindleMetadata(gcodeConfig || {}).power !== 0) {
            throw new Error('Do not combine spindle-on and spindle-off toolpaths in one job.');
        }
        if (type !== 'vector' || !['path', 'outline', 'pocket'].includes(gcodeConfig?.pathType)) {
            throw new Error('Spindle-off jobs require vector toolpaths: On the Path, Outline or Fill.');
        }
        if (Boolean(materials?.isRotate) !== isRotate) {
            throw new Error('All toolpaths in a job must use the same flat or rotary coordinate mode.');
        }
        if (isRotate && (!Number.isFinite(diameter) || diameter <= 0 || Number(materials.diameter) !== diameter)) {
            throw new Error('Rotary toolpaths require a common positive cylinder diameter.');
        }
    }
}
