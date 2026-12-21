import { test } from 'tape';
import { applyPenToolConfig, preparePenProfile, validatePenToolpath } from '../src/shared/lib/penPlotter';
import GcodeGenerator from '../src/server/lib/GcodeGenerator/GcodeGenerator';
import { percentToRpm, rpmToPercent, getCncSpindleMetadata, validateCncSpindleOffToolpaths } from '../src/shared/lib/cncSpindleSpeed';

const toolPath = {
    headType: 'cnc',
    data: [
        { G: 90 },
        { M: 3, P: 100 },
        { G: 1, X: 10, Y: 20, F: 'workSpeed' },
        { M: 4, S: 100 },
        { M: 5 }
    ]
};

test('CNC spindle disabled: export removes stale spindle starts and retains movement', (t) => {
    const generator = new GcodeGenerator();
    const lines = generator.parseAsCNC(toolPath, { spindleEnabled: false, workSpeed: 600 });
    t.deepEqual(lines, ['M5', 'G90', 'G1 X10.00 Y20.00 F600', 'M5', 'M5']);
    t.end();
});

test('CNC legacy and enabled profiles retain existing spindle commands', (t) => {
    const generator = new GcodeGenerator();
    const expected = ['G90', 'M3 P100', 'G1 X10.00 Y20.00 F600', 'M4 S100', 'M5'];
    t.deepEqual(generator.parseAsCNC(toolPath, { workSpeed: 600 }), expected);
    t.deepEqual(generator.parseAsCNC(toolPath, { spindleEnabled: true, workSpeed: 600 }), expected);
    t.end();
});

test('CNC dispatcher uses the spindle-disabled configuration', (t) => {
    const generator = new GcodeGenerator();
    const config = { spindleEnabled: false, workSpeed: 600 };
    t.deepEqual(generator.parseToolPathObjToGcode(toolPath, config),
        ['M5', 'G90', 'G1 X10.00 Y20.00 F600', 'M5', 'M5']);
    t.equal(generator.parseToolPathObjToGcode({ headType: 'unknown' }, config), null);
    t.equal(generator.parseToolPathObjToGcode({ headType: 'printing' }, config), '');
    t.end();
});

test('CNC spindle speed is applied only to enabled spindle commands', (t) => {
    const generator = new GcodeGenerator();
    t.deepEqual(generator.parseAsCNC(toolPath, { spindleEnabled: true, spindleSpeed: 75, workSpeed: 600 }),
        ['G90', 'M3 P75', 'G1 X10.00 Y20.00 F600', 'M4 P75', 'M5']);
    t.deepEqual(generator.parseAsCNC(toolPath, { spindleEnabled: false, spindleSpeed: 75, workSpeed: 600 }),
        ['M5', 'G90', 'G1 X10.00 Y20.00 F600', 'M5', 'M5']);
    t.deepEqual(generator.parseAsCNC(toolPath, { spindleEnabled: true, spindleSpeed: 0, workSpeed: 600 }),
        ['M5', 'G90', 'G1 X10.00 Y20.00 F600', 'M5', 'M5']);
    for (const speed of [1, 10, 25, 49, 50, 100]) {
        t.deepEqual(generator.parseAsCNC(toolPath, { spindleEnabled: true, spindleSpeed: speed, workSpeed: 600 }),
            ['G90', `M3 P${speed}`, 'G1 X10.00 Y20.00 F600', `M4 P${speed}`, 'M5']);
    }
    t.throws(() => generator.parseAsCNC(toolPath, { spindleEnabled: true, spindleSpeed: -1 }), /between 0 and 100/);
    t.throws(() => generator.parseAsCNC(toolPath, { spindleEnabled: true, spindleSpeed: 101 }), /between 0 and 100/);
    t.end();
});

test('linked speed conversion uses selected module maximum', (t) => {
    t.equal(percentToRpm(75, 18000), 13500);
    t.equal(rpmToPercent(13500, 18000), 75);
    t.equal(percentToRpm(50, 12000), 6000);
    t.equal(rpmToPercent(0, 18000), 0);
    t.equal(rpmToPercent(18001, 18000), 100);
    t.equal(rpmToPercent(10000, 18000), 56);
    t.end();
});

test('CNC header metadata follows the requested spindle speed', (t) => {
    t.deepEqual(getCncSpindleMetadata({ spindleEnabled: true, spindleSpeed: 25 }), { power: 25, maxPower: 63.75 });
    t.deepEqual(getCncSpindleMetadata({ spindleEnabled: false, spindleSpeed: 75 }), { power: 0, maxPower: 0 });
    t.deepEqual(getCncSpindleMetadata({ spindleEnabled: true, spindleSpeed: 0 }), { power: 0, maxPower: 0 });
    t.deepEqual(getCncSpindleMetadata({}), { power: 100, maxPower: 255 });
    t.deepEqual(getCncSpindleMetadata({ spindleSpeed: 25 }, 1000), { power: 25, maxPower: 250 });
    t.throws(() => getCncSpindleMetadata({ spindleSpeed: 101 }), /between 0 and 100/);
    t.end();
});

test('CNC output corrects the external engine laser banner', (t) => {
    const generator = new GcodeGenerator();
    const path = { data: [{ C: '; G-code for laser engraving' }, { G: 90 }] };
    t.deepEqual(generator.parseAsCNC(path, {}), ['; G-code for CNC machining', 'G90']);
    t.end();
});

test('Pen profile defaults and one-pass configuration', (t) => {
    const settings = preparePenProfile({ tool_type: { default_value: 'pen' } }, true);
    t.equal(settings.diameter.default_value, 0.5);
    t.equal(settings.step_over.default_value, 0.4);
    t.equal(settings.step_down.default_value, 0.1);
    t.equal(settings.spindle_enabled.default_value, false);
    const config = { spindleEnabled: true, spindleSpeed: 100, targetDepth: 2, stepDown: 0.1, stepOver: 0.4,
        safetyHeight: 3, stopHeight: 5, enableTab: true, multiPassEnabled: true, pathType: 'pocket' };
    const params = { toolDiameter: 0.5 };
    applyPenToolConfig(config, params, true);
    t.equal(config.targetDepth, 0.1);
    t.equal(config.enableTab, false);
    t.equal(config.multiPasses, 1);
    t.equal(params.toolType, 'flat');
    const penPath = { type: 'vector', materials: {}, gcodeConfig: config, toolParams: params };
    for (const pathType of ['path', 'outline', 'pocket']) {
        config.pathType = pathType;
        t.doesNotThrow(() => validatePenToolpath(penPath));
    }
    t.doesNotThrow(() => validatePenToolpath({ ...penPath, materials: { isRotate: true, diameter: 50 } }));
    t.throws(() => validatePenToolpath({ ...penPath, materials: { isRotate: true } }), /positive cylinder diameter/);
    t.throws(() => validatePenToolpath({ ...penPath, materials: { isRotate: true, diameter: 0.2 } }), /less than its radius/);
    t.throws(() => validatePenToolpath({ ...penPath, gcodeConfig: { ...config, spindleEnabled: true } }), /Invalid pen/);
    t.throws(() => validatePenToolpath({ ...penPath, gcodeConfig: { ...config, targetDepth: 2 } }), /Invalid pen/);
    t.deepEqual(new GcodeGenerator().parseAsCNC(toolPath, { penPlotter: true, spindleEnabled: true, spindleSpeed: 100, workSpeed: 600 }),
        ['M5', 'G90', 'G1 X10.00 Y20.00 F600', 'M5', 'M5']);
    t.end();
});

test('Multiple spindle-off vector toolpaths', (t) => {
    const path = {
        type: 'vector',
        materials: { isRotate: false },
        toolParams: { definitionId: 'same-tool', toolType: 'flat', toolDiameter: 0.5 },
        gcodeConfig: { spindleEnabled: false, spindleSpeed: 100, pathType: 'path', workSpeed: 600 }
    };
    const outline = { ...path, gcodeConfig: { ...path.gcodeConfig, pathType: 'outline', workSpeed: 800 } };
    const fill = { ...path, gcodeConfig: { ...path.gcodeConfig, pathType: 'pocket', spindleEnabled: true, spindleSpeed: 0 } };
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([path]));
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([path, outline, fill]));
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([fill, path]));
    const generator = new GcodeGenerator();
    const lines = [path, outline, fill].flatMap(({ gcodeConfig }) => generator.parseAsCNC(toolPath, gcodeConfig));
    t.equal(lines.filter(line => /^M[34]\b/.test(line)).length, 0);
    t.deepEqual(lines.filter(line => line.startsWith('G1')), [
        'G1 X10.00 Y20.00 F600', 'G1 X10.00 Y20.00 F800', 'G1 X10.00 Y20.00 F600'
    ]);
    t.equal(lines[0], 'M5');
    t.equal(lines[lines.length - 1], 'M5');
    const on = { ...path, gcodeConfig: { ...path.gcodeConfig, spindleEnabled: true } };
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([path, on]));
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([on, path]));
    t.throws(() => validateCncSpindleOffToolpaths([path, { ...path, type: 'image' }]), /vector toolpaths/);
    const relief = { ...on, type: 'sculpt', gcodeConfig: { ...on.gcodeConfig, pathType: 'relief' } };
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([path, relief]));
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([relief, path]));
    t.throws(() => validateCncSpindleOffToolpaths([path, { ...relief, gcodeConfig: { ...relief.gcodeConfig, spindleEnabled: false } }]), /vector toolpaths/);
    t.throws(() => validateCncSpindleOffToolpaths([path, { ...path, materials: { isRotate: true } }]), /same flat or rotary/);
    t.end();
});

test('Rotary spindle-off jobs preserve cylindrical B/Y/Z movement', (t) => {
    const rotary = {
        type: 'vector',
        materials: { isRotate: true, diameter: 50 },
        toolParams: { toolDiameter: 0.5 },
        gcodeConfig: { pathType: 'path', stepDown: 0.1, stepOver: 0.4, safetyHeight: 3, stopHeight: 5, workSpeed: 600 }
    };
    applyPenToolConfig(rotary.gcodeConfig, rotary.toolParams, true);
    for (const pathType of ['path', 'outline', 'pocket']) {
        const path = { ...rotary, gcodeConfig: { ...rotary.gcodeConfig, pathType } };
        t.doesNotThrow(() => validatePenToolpath(path));
        t.doesNotThrow(() => validateCncSpindleOffToolpaths([rotary, path]));
    }
    t.throws(() => validateCncSpindleOffToolpaths([{ ...rotary, materials: { isRotate: true, diameter: 0 } }]), /positive cylinder diameter/);
    t.throws(() => validateCncSpindleOffToolpaths([rotary, { ...rotary, materials: { isRotate: true, diameter: 60 } }]), /common positive cylinder diameter/);
    const rotaryToolPath = {
        headType: 'cnc',
        isRotate: true,
        diameter: 50,
        rotationB: 15,
        positionY: 4,
        data: [
            { G: 90 }, { M: 3, P: 100 }, { G: 0, Z: 30 },
            { G: 0, B: 0, Y: 0 }, { G: 0, Z: 28 }, { G: 1, Z: 24.9 },
            { G: 1, B: 90, Y: 10, F: 'workSpeed' },
            { G: 0, Z: 30 }, { M: 5 }
        ]
    };
    const lines = new GcodeGenerator().parseAsCNC(rotaryToolPath, rotary.gcodeConfig);
    t.deepEqual(lines, [
        'M5', 'G90', 'G0 Z30.00', 'G0 B15.00 Y4.00', 'G0 Z28.00', 'G1 Z24.90',
        'G1 B105.00 Y14.00 F600', 'G0 Z30.00', 'M5', 'M5'
    ]);
    t.end();
});
