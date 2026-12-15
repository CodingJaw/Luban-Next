import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import { percentToRpm } from '../../../shared/lib/cncSpindleSpeed';

const maxRpmByToolhead = {
    levelTwoCNCToolheadForSM2: 18000,
    standardCNCToolheadForSM2: 12000
};

export default function CncSpindleSpeed({ value, disabled, onChange }) {
    const toolhead = useSelector(state => state.machine.toolHead?.cncToolhead);
    const maxRpm = maxRpmByToolhead[toolhead];
    const saved = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100;
    const [percent, setPercent] = useState(saved);
    const lastCommitted = useRef(saved);

    useEffect(() => {
        setPercent(saved);
        lastCommitted.current = saved;
    }, [saved]);

    const commit = (next) => {
        setPercent(next);
        if (lastCommitted.current !== next) {
            lastCommitted.current = next;
            onChange(next);
        }
    };
    const effectivePercent = disabled ? 0 : percent;
    const estimatedRpm = maxRpm ? percentToRpm(effectivePercent, maxRpm) : null;
    let estimatedRpmText = 'Unavailable';
    if (effectivePercent === 0) {
        estimatedRpmText = '0 RPM';
    } else if (estimatedRpm !== null) {
        estimatedRpmText = `${estimatedRpm.toLocaleString()} RPM`;
    }
    const spindleCommand = effectivePercent === 0 ? 'M5' : `M3 P${effectivePercent}`;

    return (
        <div className="margin-vertical-8" style={{ width: '100%' }}>
            <div className="sm-flex justify-space-between">
                <span>Spindle speed</span>
                <span>{percent}%</span>
            </div>
            <input
                aria-label="Spindle speed percentage"
                type="range"
                min={0}
                max={100}
                step={1}
                value={percent}
                disabled={disabled}
                style={{ width: '100%' }}
                onChange={(event) => setPercent(Number(event.target.value))}
                onPointerUp={(event) => commit(Number(event.currentTarget.value))}
                onKeyUp={(event) => commit(Number(event.currentTarget.value))}
                onBlur={(event) => commit(Number(event.currentTarget.value))}
            />
            <div className="sm-flex justify-space-between">
                <span>0%</span><span>50%</span><span>100%</span>
            </div>
            <div className="sm-parameter-row" aria-live="polite">
                <span className="sm-parameter-row__label">Estimated spindle speed</span>
                <span>{estimatedRpmText}</span>
            </div>
            <div className="sm-parameter-row">
                <span className="sm-parameter-row__label">G-code (spindle start/stop)</span>
                <code>{spindleCommand}</code>
            </div>
            {!disabled && percent > 0 && percent < 50 && (
                <p style={{ color: '#a15c00', lineHeight: '18px' }}>
                    Low speed requested. Actual RPM may be limited by the CNC module.
                </p>
            )}
            {!disabled && percent === 0 && (
                <p style={{ color: '#a15c00', lineHeight: '18px' }}>Zero means spindle off; experimental export only.</p>
            )}
            {disabled && <p>Rotation disabled; saved speed retained.</p>}
        </div>
    );
}

CncSpindleSpeed.propTypes = {
    value: PropTypes.number,
    disabled: PropTypes.bool,
    onChange: PropTypes.func.isRequired
};
