import { test } from 'tape';
import GcodeGenerator from '../src/server/lib/GcodeGenerator/GcodeGenerator';
import { applyPenToolConfig } from '../src/shared/lib/penPlotter';
import { validateCncSpindleOffToolpaths } from '../src/shared/lib/cncSpindleSpeed';

require('ts-node').register({
    transpileOnly: true,
    compilerOptions: {
        module: 'commonjs',
        esModuleInterop: true,
    },
});

const {
    cncToolsDiffer,
    resolveToolChangeZOffset,
    buildCncToolChangeLines,
} = require('../src/shared/lib/cncToolChange');

const carving = {
    definitionId: 'tool.default_CVbit',
    definitionName: 'Carving V-bit',
    toolType: 'vbit',
    toolDiameter: 3.175,
    toolAngle: 30,
    toolShaftDiameter: 3.175,
};

const flat = {
    definitionId: 'tool.default_FEM1.5',
    definitionName: 'Flat End Mill 1.5',
    toolType: 'flat',
    toolDiameter: 1.5,
    toolAngle: 180,
    toolShaftDiameter: 1.5,
};

test('same tool emits nothing', (t) => {
    t.equal(cncToolsDiffer(carving, { ...carving }), false);
    t.equal(cncToolsDiffer({}, {}), false);
    t.equal(cncToolsDiffer(null, undefined), false);
    t.deepEqual(buildCncToolChangeLines(
        { toolParams: carving, gcodeConfig: { jogSpeed: 1500 } },
        { toolParams: { ...carving }, gcodeConfig: { jogSpeed: 1200 } }
    ), []);
    t.end();
});

test('missing offset is zero and still pauses', (t) => {
    t.equal(resolveToolChangeZOffset(undefined), 0);
    t.equal(resolveToolChangeZOffset({}), 0);
    t.equal(resolveToolChangeZOffset({ toolChangeZOffset: Number.NaN }), 0);

    const lines = buildCncToolChangeLines(
        { toolParams: carving, gcodeConfig: { jogSpeed: 1500 } },
        { toolParams: flat }
    );
    t.deepEqual(lines, [
        '; Tool change: Carving V-bit -> Flat End Mill 1.5',
        '; Z offset 0 mm. Positive means the new tool is longer.',
        'M600',
        'G0 X0 Y0 F1500',
        'G0 Z5 F1500',
        'G1 Z0 F300',
        'M600',
        'G92 Z0',
    ]);
    t.equal(lines.some((line) => line.indexOf('M5') === 0), false);
    t.equal(lines.indexOf('M600') < lines.findIndex((line) => /^G0 Z/.test(line)), true);
    t.end();
});

test('offset 2, 0, and -1 emit the pause block', (t) => {
    const previous = { toolParams: carving, gcodeConfig: { jogSpeed: 1500 } };

    t.deepEqual(buildCncToolChangeLines(previous, {
        toolParams: { ...flat, toolChangeZOffset: 2 },
    }), [
        '; Tool change: Carving V-bit -> Flat End Mill 1.5',
        '; Z offset 2 mm. Positive means the new tool is longer.',
        'M600',
        'G0 X0 Y0 F1500',
        'G0 Z7 F1500',
        'G1 Z2 F300',
        'M600',
        'G92 Z0',
    ]);

    t.deepEqual(buildCncToolChangeLines(previous, {
        toolParams: { ...flat, toolChangeZOffset: 0 },
    }), [
        '; Tool change: Carving V-bit -> Flat End Mill 1.5',
        '; Z offset 0 mm. Positive means the new tool is longer.',
        'M600',
        'G0 X0 Y0 F1500',
        'G0 Z5 F1500',
        'G1 Z0 F300',
        'M600',
        'G92 Z0',
    ]);

    t.deepEqual(buildCncToolChangeLines(previous, {
        toolParams: { ...flat, toolChangeZOffset: -1 },
    }), [
        '; Tool change: Carving V-bit -> Flat End Mill 1.5',
        '; Z offset -1 mm. Positive means the new tool is longer.',
        'M600',
        'G0 X0 Y0 F1500',
        'G0 Z4 F1500',
        'G1 Z-1 F300',
        'M600',
        'G92 Z0',
    ]);
    t.end();
});

test('rotary tool change is refused', (t) => {
    t.throws(
        () => buildCncToolChangeLines(
            { toolParams: carving, materials: { isRotate: true } },
            { toolParams: flat }
        ),
        /rotary/i
    );
    t.throws(
        () => buildCncToolChangeLines(
            { toolParams: carving },
            { toolParams: flat, materials: { isRotate: true } }
        ),
        /rotary/i
    );
    t.end();
});

test('Different pen profiles use the existing CNC tool change with spindle off', (t) => {
    const first = {
        type: 'vector',
        materials: { isRotate: false },
        toolParams: { ...flat, definitionId: 'pen.black', definitionName: 'Black pen', toolDiameter: 0.5 },
        gcodeConfig: { pathType: 'path', workSpeed: 900, jogSpeed: 1500, stepDown: 0.1 }
    };
    const second = {
        ...first,
        toolParams: { ...first.toolParams, definitionId: 'pen.red', definitionName: 'Red pen' },
        gcodeConfig: { ...first.gcodeConfig }
    };
    applyPenToolConfig(first.gcodeConfig, first.toolParams, true);
    applyPenToolConfig(second.gcodeConfig, second.toolParams, true);
    t.doesNotThrow(() => validateCncSpindleOffToolpaths([first, second]));
    t.equal(cncToolsDiffer(first.toolParams, second.toolParams), true);
    t.deepEqual(buildCncToolChangeLines(first, first), []);
    const change = buildCncToolChangeLines(first, second);
    t.deepEqual(change, [
        '; Tool change: Black pen -> Red pen',
        '; Z offset 0 mm. Positive means the new tool is longer.',
        'M600',
        'G0 X0 Y0 F1500',
        'G0 Z5 F1500',
        'G1 Z0 F300',
        'M600',
        'G92 Z0',
    ]);
    const generator = new GcodeGenerator();
    const toolPath = { data: [{ G: 90 }, { M: 3, P: 100 }, { G: 1, X: 10, Y: 20 }, { M: 5 }] };
    const firstLines = generator.parseAsCNC(toolPath, first.gcodeConfig);
    const secondLines = generator.parseAsCNC(toolPath, second.gcodeConfig);
    const combined = [...firstLines, ...change, ...secondLines];
    t.equal(firstLines[firstLines.length - 1], 'M5');
    t.equal(secondLines[0], 'M5');
    t.equal(combined.filter(line => /^M[34]\b/.test(line)).length, 0);
    t.equal(combined.filter(line => line === 'M600').length, 2);
    t.end();
});

test('Changing between pen and CNC bit requires a tool change even for the same profile ID', (t) => {
    const cutting = { toolParams: flat, gcodeConfig: { spindleEnabled: true, spindleSpeed: 75 } };
    const drawing = { ...cutting, gcodeConfig: { penPlotter: true, spindleEnabled: false, spindleSpeed: 0 } };
    t.equal(cncToolsDiffer(cutting.toolParams, drawing.toolParams), false);
    t.equal(buildCncToolChangeLines(cutting, drawing).filter(line => line === 'M600').length, 2);
    t.equal(buildCncToolChangeLines(drawing, cutting).filter(line => line === 'M600').length, 2);
    t.deepEqual(buildCncToolChangeLines(cutting, { ...cutting, gcodeConfig: { spindleEnabled: false } }), []);
    t.deepEqual(buildCncToolChangeLines(drawing, drawing), []);
    t.end();
});

test('Mixed milling and pen jobs preserve spindle state and tool-change pauses', (t) => {
    const mill = {
        type: 'vector',
        materials: { isRotate: false },
        toolParams: { ...flat, definitionId: 'mill.ball', definitionName: 'Ball End Mill', toolType: 'ball', toolDiameter: 2 },
        gcodeConfig: { pathType: 'outline', workSpeed: 900, jogSpeed: 1500, spindleEnabled: true, spindleSpeed: 100 }
    };
    const black = {
        ...mill,
        toolParams: { ...flat, definitionId: 'pen.black', definitionName: 'Pen', toolDiameter: 0.5 },
        gcodeConfig: { pathType: 'path', workSpeed: 900, jogSpeed: 1500, stepDown: 0.1 }
    };
    applyPenToolConfig(black.gcodeConfig, black.toolParams, true);
    const red = {
        ...black,
        toolParams: { ...black.toolParams, definitionId: 'pen.red', definitionName: 'Pen red' },
        gcodeConfig: { ...black.gcodeConfig, pathType: 'pocket' }
    };
    // Deliberately include spindle-start commands in the generated toolpath,
    // as the native CNC generator does even for a pen.
    const toolPath = {
        data: [{ G: 90 }, { M: 3, P: 100 }, { G: 1, X: 10, Y: 20 }, { M: 5 }]
    };
    const generator = new GcodeGenerator();
    const orders = [
        { paths: [mill, black, red], powers: [100, 0, 0], changes: 2 },
        { paths: [black, mill, red], powers: [0, 100, 0], changes: 2 },
        { paths: [mill, black, black], powers: [100, 0, 0], changes: 1 },
    ];
    for (const { paths, powers, changes } of orders) {
        t.doesNotThrow(() => validateCncSpindleOffToolpaths(paths));
        const lines = paths.flatMap((item, i) => [
            ...(i > 0 ? buildCncToolChangeLines(paths[i - 1], item) : []),
            ...generator.parseAsCNC(toolPath, item.gcodeConfig)
        ]);
        let spindlePower = 0;
        const drawingPowers = [];
        for (const line of lines) {
            if (/^M[34]\b/.test(line)) {
                spindlePower = Number(line.match(/P(\d+)/)?.[1]);
            } else if (line === 'M5') {
                spindlePower = 0;
            } else if (line === 'M600') {
                t.equal(spindlePower, 0, 'Spindle command is off at each pause');
            } else if (/^G1 X/.test(line)) {
                drawingPowers.push(spindlePower);
            }
        }
        t.deepEqual(drawingPowers, powers);
        t.equal(lines.filter(line => line === 'M600').length, changes * 2);
        t.equal(lines.filter(line => line === 'G92 Z0').length, changes);
        t.equal(lines[lines.length - 1], 'M5');
    }
    t.end();
});
