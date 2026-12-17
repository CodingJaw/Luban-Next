// Pen is a profile type, not a new bit geometry understood by LunarTPP.
// Keep a separate persisted marker and use the existing flat tool geometry.
export const PEN_DEFAULTS = {
    diameter: 0.5,
    angle: 180,
    shaft_diameter: 3.175,
    spindle_enabled: false,
    spindle_speed: 0,
    work_speed: 900,
    plunge_speed: 60,
    jog_speed: 1500,
    step_down: 0.1,
    step_over: 0.4,
    safety_height: 3,
    stop_height: 5
};

export const PEN_LABELS = {
    diameter: 'Pen stroke width',
    work_speed: 'Drawing speed',
    plunge_speed: 'Pen lowering speed',
    jog_speed: 'Travel speed',
    step_down: 'Pen-down depth',
    step_over: 'Fill stroke spacing',
    safety_height: 'Pen-up height',
    stop_height: 'Stop height'
};

export function preparePenProfile(settings, reset = false) {
    if (settings.tool_type?.default_value !== 'pen') {
        return settings;
    }
    for (const [key, value] of Object.entries(PEN_DEFAULTS)) {
        const current = settings[key] || {};
        const unit = key.endsWith('_speed') ? 'mm/min' : 'mm';
        settings[key] = {
            label: PEN_LABELS[key] || key,
            type: 'float',
            unit,
            min: 0.01,
            ...current,
            default_value: reset ? value : (current.default_value ?? value)
        };
    }
    settings.spindle_enabled.default_value = false;
    settings.spindle_speed.default_value = 0;
    settings.angle.default_value = 180;
    return settings;
}

export function applyPenToolConfig(config, toolParams, isPen) {
    config.penPlotter = isPen;
    if (!isPen) {
        return;
    }
    config.spindleEnabled = false;
    config.spindleSpeed = 0;
    config.toolType = 'flat';
    config.targetDepth = config.stepDown;
    config.enableTab = false;
    config.multiPassEnabled = false;
    config.multiPasses = 1;
    toolParams.toolType = 'flat';
    toolParams.toolAngle = 180;
}

export function validatePenToolpath(path) {
    const config = path.gcodeConfig || {};
    if (config.penPlotter !== true) {
        return;
    }
    if (path.type !== 'vector' || path.materials?.isRotate
        || !['path', 'outline', 'pocket'].includes(config.pathType)) {
        throw new Error('Pen profiles support only flat vector On the Path, Outline or Fill.');
    }
    if (config.spindleEnabled !== false || config.spindleSpeed !== 0
        || config.enableTab || config.multiPassEnabled || config.multiPasses !== 1
        || config.stepDown !== config.targetDepth
        || !Number.isFinite(config.targetDepth) || config.targetDepth <= 0
        || !Number.isFinite(config.stepOver) || config.stepOver <= 0
        || !Number.isFinite(path.toolParams?.toolDiameter) || path.toolParams.toolDiameter <= 0
        || !Number.isFinite(config.safetyHeight) || config.safetyHeight <= 0
        || !Number.isFinite(config.stopHeight) || config.stopHeight < config.safetyHeight) {
        throw new Error('Invalid pen settings: spindle must be off, one pass, positive depth/width/spacing and safe lift heights.');
    }
}

// Permit the dedicated Pen profile in Workspace without changing the existing
// machine protocol or enabling spindle-disabled milling exports.
export function canLoadPenWorkspaceFile(file) {
    if (!file) return false;
    return !file.spindleDisabledExportOnly || (file.type === 'cnc' && file.penPlotter === true);
}
