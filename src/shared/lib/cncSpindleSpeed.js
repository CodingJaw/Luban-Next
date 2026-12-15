// A single saved percentage is the source of truth. Firmware accepts whole-percent values.
export function percentToRpm(percent, maxRpm) {
    return Math.round(percent * maxRpm / 100);
}

export function rpmToPercent(rpm, maxRpm) {
    return Math.max(0, Math.min(100, Math.round(rpm * 100 / maxRpm)));
}
