import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import { percentToRpm, rpmToPercent } from '../../../shared/lib/cncSpindleSpeed';

const maxRpmByToolhead = {
    levelTwoCNCToolheadForSM2: 18000,
    standardCNCToolheadForSM2: 12000
};

export default function CncSpindleSpeed({ value, disabled, onChange }) {
    const toolhead = useSelector(state => state.machine.toolHead?.cncToolhead);
    const maxRpm = maxRpmByToolhead[toolhead];
    const saved = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100;
    const [percent, setPercent] = useState(saved);
    const [rpmText, setRpmText] = useState(maxRpm ? String(percentToRpm(saved, maxRpm)) : '');
    const lastCommitted = useRef(saved);

    useEffect(() => {
        setPercent(saved);
        setRpmText(maxRpm ? String(percentToRpm(saved, maxRpm)) : '');
        lastCommitted.current = saved;
    }, [saved, maxRpm]);

    const preview = (next) => {
        setPercent(next);
        setRpmText(maxRpm ? String(percentToRpm(next, maxRpm)) : '');
    };
    const commit = (next) => {
        preview(next);
        if (lastCommitted.current !== next) {
            lastCommitted.current = next;
            onChange(next);
        }
    };
    const finishRpm = () => {
        if (rpmText.trim() === '' || !Number.isFinite(Number(rpmText))) {
            preview(percent);
            return;
        }
        commit(rpmToPercent(Number(rpmText), maxRpm));
    };

    return (
        <div className="margin-vertical-8" style={{ width: '100%' }}>
            <div className="sm-flex justify-space-between">
                <label>Spindle speed</label>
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
                onChange={(event) => preview(Number(event.target.value))}
                onPointerUp={(event) => commit(Number(event.currentTarget.value))}
                onKeyUp={(event) => commit(Number(event.currentTarget.value))}
                onBlur={(event) => commit(Number(event.currentTarget.value))}
            />
            <div className="sm-flex justify-space-between">
                <span>0%</span><span>50%</span><span>100%</span>
            </div>
            {maxRpm ? (
                <label className="sm-parameter-row">
                    <span className="sm-parameter-row__label">Estimated RPM</span>
                    <input
                        aria-label="Estimated spindle RPM"
                        type="number"
                        min={0}
                        max={maxRpm}
                        step={1}
                        value={rpmText}
                        disabled={disabled}
                        style={{ width: '100px' }}
                        onChange={(event) => {
                            const raw = event.target.value;
                            setRpmText(raw);
                            if (raw !== '' && Number.isFinite(Number(raw))) {
                                setPercent(rpmToPercent(Number(raw), maxRpm));
                            }
                        }}
                        onBlur={finishRpm}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                event.currentTarget.blur();
                            }
                        }}
                    />
                </label>
            ) : (
                <p>RPM estimate unavailable for the selected CNC module.</p>
            )}
            {!disabled && percent > 0 && percent < 50 && (
                <p style={{ color: '#a15c00', lineHeight: '18px' }}>
                    Below validated operating range. Export requires 50–100% or zero (spindle off).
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
