// Restricted, unloaded Artisan test mode. This validates the exported text,
 // not the firmware's behavior or the physical machine's coordinate setup.
export function hasPenMarker(text) {
    return /^;\s*pen_plotter:\s*true\s*$/im.test(text);
}

export function hasSpindleDisabledMarker(text) {
    return /^;\s*spindle_disabled_export_only:\s*true\s*$/im.test(text);
}

export function validatePenLiveFile(text) {
    const required = [
        /^;\s*header_type:\s*cnc\s*$/im,
        /^;\s*machine:\s*A400\s*$/im,
        /^;\s*tool_head:\s*levelTwoCNCToolheadForSM2\s*$/im,
        /^;\s*is_rotate:\s*false\s*$/im,
        /^;\s*spindle_speed\(%\):\s*0\s*$/im
    ];
    if (!hasPenMarker(text) || !hasSpindleDisabledMarker(text) || !required.every(pattern => pattern.test(text))) {
        throw new Error('Not a marked flat Artisan 200W Pen export.');
    }
    const lines = text.split(/\r?\n/).map(line => line.split(';')[0].trim().toUpperCase()).filter(Boolean);
    if (lines[0] !== 'M5' || lines[lines.length - 1] !== 'M5') {
        throw new Error('Pen test must start and end with M5.');
    }
    let absolute = false;
    let millimeters = false;
    let z = null;
    for (const line of lines) {
        if (line === 'M5') continue;
        if (line === 'G90') {
            absolute = true;
            continue;
        }
        if (line === 'G21') {
            millimeters = true;
            continue;
        }
        if (!absolute || !millimeters || !/^G[01](?:\s+[XYZF][+-]?(?:\d+(?:\.\d*)?|\.\d+))+$/i.test(line)) {
            throw new Error('Unsupported command in Pen test: ' + line);
        }
        const words = line.split(/\s+/);
        const values = {};
        for (const word of words.slice(1)) {
            const key = word[0];
            if (Object.prototype.hasOwnProperty.call(values, key)) throw new Error('Repeated axis in Pen test.');
            values[key] = Number(word.slice(1));
        }
        if (values.Z !== undefined) {
            if (values.X !== undefined || values.Y !== undefined || values.Z < -0.1 || values.Z > 5) {
                throw new Error('Pen test Z must be independent and between -0.1 and 5 mm.');
            }
            z = values.Z;
        }
        if ((values.X !== undefined || values.Y !== undefined) && (z === null || (words[0] === 'G0' && z <= 0))) {
            throw new Error('Pen test rapid XY requires a lifted pen.');
        }
        if (values.F !== undefined && (values.F <= 0 || values.F > 1500)) throw new Error('Pen test feed exceeds 1500 mm/min.');
    }
    if (z === null || z <= 0) throw new Error('Pen test must finish lifted.');
    return true;
}
