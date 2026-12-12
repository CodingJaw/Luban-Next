import fs from 'fs';
import gulp from 'gulp';
import nodemon from 'gulp-nodemon';
import log from 'fancy-log';
import PluginError from 'plugin-error';
import webpack from 'webpack';

//
// Development Copy
//
export function serverCopyDevelopment() {
    const files = ['src/server/{i18n,views}/**/*'];
    return gulp
        .src(files, { base: 'src/server' })
        .pipe(gulp.dest('output/src/server'));
}

//
// Development Build
//
export function serverBuildDevelopment(cb) {
    const exec = require('child_process').exec;
    exec('npm run build:server', () => {
        cb();
    });
}

//
// Development Start
//
export function serverStartDevelopment(cb) {
    const args = (process.env.ARGS && process.env.ARGS.split(' ')) || [];

    // The server TypeScript watcher emits the root package.json into output/.
    // Keep Electron's manifest separate so that recompilation cannot overwrite it.
    const launcherDir = './output/electron-dev';
    const appManifest = JSON.parse(fs.readFileSync('src/package.json', 'utf8'));
    appManifest.main = 'bootstrap.js';
    if (!fs.existsSync('output/src/main.js')) {
        throw new Error('Missing output/src/main.js; run npm run build-dev first.');
    }
    fs.mkdirSync(launcherDir, { recursive: true });
    fs.writeFileSync(`${launcherDir}/package.json`, `${JSON.stringify(appManifest, null, 2)}\n`, 'utf8');
    fs.writeFileSync(`${launcherDir}/bootstrap.js`, "require('../src/main.js');\n", 'utf8');
    log(`Development Electron launcher: ${launcherDir} (v${appManifest.version})`);
    const sandboxFlag = process.platform === 'linux' && process.env.LUBAN_DEV_NO_SANDBOX === '1'
        ? ' --no-sandbox' : '';

    nodemon({
        restartable: 'rs',
        script: launcherDir,
        // script: './bin/cli',
        args: args,
        ignore: [
            '.git',
            'node_modules/**/node_modules',
            'packages/luban-platform/dist',
        ],
        delay: 8000,
        verbose: true,
        exec: `electron${sandboxFlag} --inspect --trace-warnings`,
        // exec: 'electron --inspect-brk',
        execMap: {
            js: 'node --harmony',
        },
        events: process.platform === 'darwin' ? {
            restart:
                "osascript -e 'display notification \"App restarted due to:\n'$FILENAME'\" with title \"nodemon\"'",
        } : {},
        watch: [
            'packages/luban-platform/',
            'src/shared/',
            'src/server/',
        ],
        env: {
            NODE_ENV: 'development',
        },
        ext: 'js json ts',
        // tasks: ['serverBuildDevelopment'],
        tasks: [],
        done: cb,
        stdout: false,
    })
        .once('quit', (code) => {
            log('nodedmon has quit with code', code);
            process.exit();
        })
        .on('restart', (files) => {
            log('App restarted due to: ', files);
        })
        .on('readable', function handleReadable() {
            this.stdout.pipe(process.stdout);
            this.stderr.pipe(process.stderr);
        });
}

//
// Production Copy
//
export function serverCopyProduction() {
    const files = ['src/server/{i18n,views}/**/*'];

    return gulp
        .src(files, { base: 'src/server' })
        .pipe(gulp.dest('dist/Luban/src/server'));
}

//
// Production Build
//
export function serverBuildProduction() {
    return new Promise((resolve) => {
        const webpackConfig = require('../../webpack.config.server.production');
        webpack(webpackConfig, (err, stats) => {
            if (err) {
                throw new PluginError('server:build', err);
            }
            log('[server:build]', stats.toString({ colors: true }));
            resolve();
        });
    });
}
