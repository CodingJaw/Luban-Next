import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { WorkflowStatus } from '@snapmaker/luban-platform';
import { controller } from '../../../communication/socket-communication';
import SocketEvent from '../../../communication/socket-events';
import { RootState } from '../../../flux/index.def';
import { GCodeFileMetadata } from '../../../flux/workspace/types';
import Switch from '../../components/Switch';
import WorkSpeed from './WorkSpeed';

const ArtisanCnc: React.FC = () => {
    const {
        cncCurrentSpindleSpeed,
        cncTargetSpindleSpeed,
        toolHead,
        workflowStatus,
        gcodeFile,
        connectionType
    } = useSelector((state: RootState) => state.workspace);
    const [percent, setPercent] = useState(Math.max(0, Math.min(100, Math.round((cncTargetSpindleSpeed || 18000) / 180))));
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const isOn = cncCurrentSpindleSpeed > 0;
    const isIdle = workflowStatus === WorkflowStatus.Idle;
    const pen = (gcodeFile as GCodeFileMetadata)?.penPlotter === true;
    const locked = pen || connectionType !== 'wifi' || (!isIdle && workflowStatus !== WorkflowStatus.Running);
    const apply = (value: number) => {
        if (locked || busy || (!isOn && isIdle)) return;
        setBusy(true);
        controller.emitEvent(SocketEvent.SetSpindleSpeed, { percent: value })
            .once(SocketEvent.SetSpindleSpeed, ({ err }) => {
                setBusy(false);
                setMessage(err ? 'Spindle command rejected.' : '');
            });
    };
    const toggle = () => {
        if (locked || busy || !isIdle || (!isOn && percent === 0)) return;
        setBusy(true);
        controller.emitEvent(SocketEvent.SwitchCNC, { headStatus: isOn, percent, toolHead })
            .once(SocketEvent.SwitchCNC, ({ err }) => {
                setBusy(false);
                setMessage(err ? 'Spindle command rejected.' : '');
            });
    };
    return (
        <div>
            {!isIdle && <WorkSpeed />}
            <div className="sm-flex justify-space-between margin-vertical-8">
                <span>Spindle rotation</span>
                <Switch loading={busy} checked={isOn} disabled={locked || !isIdle || (!isOn && percent === 0)} onClick={toggle} />
            </div>
            <div className="sm-flex justify-space-between">
                <span>Spindle speed</span><span>{pen ? 0 : percent}%</span>
            </div>
            <input
                aria-label="Workspace spindle speed percentage"
                type="range"
                min={0}
                max={100}
                step={1}
                value={pen ? 0 : percent}
                disabled={locked || busy}
                style={{ width: '100%' }}
                onChange={event => setPercent(Number(event.target.value))}
                onPointerUp={event => apply(Number(event.currentTarget.value))}
                onKeyUp={event => apply(Number(event.currentTarget.value))}
            />
            <div className="sm-flex justify-space-between">
                <span>0%</span><span>50%</span><span>100%</span>
            </div>
            <div className="sm-flex justify-space-between margin-vertical-8">
                <span>Expected: {pen ? 0 : percent * 180} RPM</span>
                <span>Current: {cncCurrentSpindleSpeed ?? 'Unavailable'} RPM</span>
            </div>
            {pen && <p>Pen job: spindle controls locked.</p>}
            {connectionType !== 'wifi' && <p>Percentage control is experimental over Artisan Wi-Fi only.</p>}
            {message && <p>{message}</p>}
        </div>
    );
};

export default ArtisanCnc;
