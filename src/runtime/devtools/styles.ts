import type { Corner } from './drag.ts'

export const gap = 20

const light = `--back:#fff;--back2:#fafafa;--g1:#f2f2f2;--g2:#ebebeb;--line:rgba(0,0,0,.08);--line2:rgba(0,0,0,.21);--hover:rgba(0,0,0,.05);--soft:#666;--text:#171717;
--red-back:#fff0f0;--red-line:#ffebeb;--red-text:#ca2a30;--veil:rgba(250,250,250,.8);--add:#036157;--add-back:#e7f6f3;
--a-green:#036157;--a-yellow:#0054ad;--a-blue:#0070f3;--a-magenta:#a51850;--a-cyan:#a51850;--a-red:#e5484d;--a-grey:#545454;color-scheme:light`
const dark = `--back:#0a0a0a;--back2:#000;--g1:#1a1a1a;--g2:#1f1f1f;--line:rgba(255,255,255,.145);--line2:rgba(255,255,255,.239);--hover:rgba(255,255,255,.066);--soft:#a0a0a0;--text:#ededed;
--red-back:#2a1314;--red-line:#3d1719;--red-text:#ff6369;--veil:rgba(0,0,0,.8);--add:#0ac5b2;--add-back:#0b2522;
--a-green:#0ac5b2;--a-yellow:#52a9ff;--a-blue:#0070f3;--a-magenta:#f76e99;--a-cyan:#f76e99;--a-red:#e5484d;--a-grey:#a0a0a0;color-scheme:dark`

// A spring that passes its end a little and comes back.
const spring =
  'linear(0,.0779 4%,.242 8%,.4247 12%,.59 16%,.7256 20%,.8273 24%,.8993 28%,.9472 32%,.9772 36%,.9945 40%,1.0034 44%,1.0079 52%,1.0059 60%,1.0026 70%,1.0008 80%,1)'
const ease = 'cubic-bezier(.23,.88,.26,.92)'
const sans = 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'
const mono = 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace'

const corner = (name: Corner, distance: number) => {
  const [up, side] = name.split('-')
  return `${up}:${distance}px;${side}:${gap}px`
}
const inCorners = (selector: string, distance: number) =>
  (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const)
    .map((name) => `${selector}[data-corner=${name}]{${corner(name, distance)};transform-origin:${name.replace('-', ' ')}}`)
    .join('\n')

export const css = `
:host{all:initial}
*{box-sizing:border-box;margin:0}
[hidden]{display:none!important}
.root{${light};color:var(--text);font:14px/20px ${sans};-webkit-font-smoothing:antialiased}
.root[data-theme=dark]{${dark}}
button,select{font:inherit;color:inherit;background:none;border:0;padding:0}
button{cursor:pointer}
button:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:2px solid #0070f3;outline-offset:2px}
button svg{display:block}
a{color:#0070f3}

.badge{position:fixed;z-index:2147483647;touch-action:none;user-select:none;-webkit-user-select:none}
${inCorners('.badge', gap)}
.badge.settling{transition:translate 491ms ${spring}}
.badge.grabbed,.badge.grabbed *{cursor:grabbing!important}
.tray{height:36px;border-radius:18px;overflow:hidden;color:#fff;background:rgba(0,0,0,.8);backdrop-filter:blur(48px);box-shadow:0 0 0 1px #171717,inset 0 0 0 1px rgba(255,255,255,.14),0 16px 32px -8px rgba(0,0,0,.24);transition:width .25s ${ease}}
.parts{display:flex;align-items:center;gap:4px;width:max-content;height:36px;padding:2px}
.badge[data-corner$=right] .parts{flex-direction:row-reverse}
.badge[data-corner$=right] .tray{margin-left:auto}
.badge[data-corner$=right] .parts{float:right}
.mark{position:relative;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;transition:background .15s}
.mark:hover,.mark[aria-expanded=true]{background:rgba(255,255,255,.14)}
.mark .shape{fill:url(#cyan)}
.folded .tray{background:#ca2a30}
.folded .mark .shape{fill:#fff}
.count{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#fff;color:#ca2a30;font:600 11px/18px ${sans};text-align:center;box-shadow:0 0 0 1px #ca2a30;pointer-events:none}
.issues{height:32px;padding:0 12px;border-radius:16px;background:#ca2a30;color:#fff;font:500 13px/32px ${sans};box-shadow:inset 0 0 0 1px rgba(255,255,255,.17);white-space:nowrap}
.issues:hover{background:#d93036}
.issues span{display:inline-block}
.issues .new{animation:roll .25s ${ease}}
@keyframes roll{from{transform:translateY(-10px);opacity:0}}
.fold{display:grid;place-items:center;width:28px;height:28px;border-radius:50%}
.fold:hover{background:rgba(255,255,255,.14)}
.badge[data-corner$=left] .fold svg{transform:scaleX(-1)}
.status{display:flex;align-items:center;gap:8px;padding:0 10px 0 4px;font:500 13px/32px ${sans};white-space:nowrap}
.badge[data-corner$=right] .status{padding:0 4px 0 10px}
.status i{width:6px;height:6px;border-radius:50%;background:#f5a623;animation:pulse 1s ease-in-out infinite alternate}
.status[data-kind=loading] i{background:#50e3c2}
@keyframes pulse{to{opacity:.35}}
.notice{position:fixed;z-index:2147483646;display:flex;align-items:center;gap:12px;height:36px;padding:0 12px;border-radius:12px;background:var(--back);box-shadow:0 0 0 1px var(--line),0 16px 24px -8px rgba(0,0,0,.1);font-size:13px}
${inCorners('.notice', gap)}
.notice button{font-weight:500;color:#0070f3}

.panel{position:fixed;z-index:2147483646;max-width:calc(100vw - ${gap * 2}px);max-height:calc(100vh - ${gap * 2 + 45}px);overflow:auto;border-radius:12px;background:var(--back);box-shadow:0 0 0 1px var(--line),0 1px 1px rgba(0,0,0,.02),0 4px 8px -4px rgba(0,0,0,.04),0 16px 24px -8px rgba(0,0,0,.06);animation:appear .15s ${ease}}
${inCorners('.panel', gap + 45)}
@keyframes appear{from{opacity:0;transform:scale(.97)}}
.menu{width:248px}
.items{padding:6px}
.item{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;height:36px;padding:0 6px;border-radius:6px;text-align:left;outline:0!important}
.item>span:last-child{display:flex;align-items:center;gap:8px;color:var(--soft)}
.item.still{color:var(--soft)}
button.item:hover,button.item:focus{background:var(--g2)}
.item .dot{width:7px;height:7px;border-radius:50%;background:#e5484d}
.foot{border-top:1px solid var(--line);background:var(--back2)}
.sheet{width:460px}
.top{display:flex;justify-content:space-between;align-items:center;height:47px;padding:0 20px;border-bottom:1px solid var(--line);color:var(--soft)}
.sheet .body{padding:12px 20px 20px}
.sheet h3{margin:8px 0;font:500 13px/20px ${sans};color:var(--soft)}
.sheet hr{margin:16px 0;border:0;border-top:1px solid var(--line)}
.row{display:flex;justify-content:space-between;gap:24px;padding:6px 0}
.row>:first-child{flex:none;color:var(--soft)}
.row>:last-child{overflow-wrap:anywhere;text-align:right}
.pref{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:6px 0}
.pref small{display:block;font-size:13px;line-height:18px;color:var(--soft)}
.plain{width:144px;height:32px;padding:0 10px;border-radius:8px;background:var(--back);box-shadow:inset 0 0 0 1px var(--line2);flex:none}
button.plain:hover{background:var(--g1)}
.plain.wide{width:auto;padding:0 12px}
.switch{position:relative;width:32px;height:18px;border-radius:9px;background:var(--line2);flex:none;transition:background .15s}
.switch::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--back);transition:translate .15s}
.switch[aria-checked=true]{background:var(--text)}
.switch[aria-checked=true]::after{translate:14px}

.overlay{position:fixed;inset:0;z-index:2147483645;overflow:auto;overscroll-behavior:contain;padding:10vh 15px 40px;background:var(--veil);backdrop-filter:blur(10px);animation:fade .15s}
@keyframes fade{from{opacity:0}}
.dialog{width:100%;max-width:960px;margin:0 auto;padding:4px;border-radius:16px;background:var(--g1);box-shadow:0 1px 1px rgba(0,0,0,.02),0 4px 8px -4px rgba(0,0,0,.04),0 16px 24px -8px rgba(0,0,0,.06);outline:0!important;animation:rise .2s cubic-bezier(.175,.885,.32,1.1)}
@keyframes rise{from{transform:translateY(8px) scale(.985)}}
@media(max-width:1200px){.dialog{max-width:960px}}
@media(max-width:992px){.dialog{max-width:720px}}
@media(max-width:768px){.dialog{max-width:540px}}
.nav{display:flex;justify-content:space-between;align-items:center;height:44px;padding:0 12px 4px 8px}
.pages{display:flex;align-items:center;gap:6px;color:var(--soft);font-size:13px;font-variant-numeric:tabular-nums}
.small{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;color:var(--text)}
.small:not(:disabled):hover{background:var(--hover)}
.small:disabled{opacity:.5;cursor:not-allowed}
.version{display:flex;align-items:center;gap:6px;height:24px;padding:0 8px;border-radius:12px;background:var(--back);color:var(--soft);font-size:12px;font-weight:500}
.version i{width:8px;height:8px;border-radius:50%;background:#45a557}
.version b{font-weight:500;background:linear-gradient(90deg,#ff1e56,#0096ff);background-clip:text;-webkit-background-clip:text;color:transparent}
.sheet2{padding:20px;border-radius:12px;background:var(--back)}
.heading{display:flex;justify-content:space-between;align-items:center;min-height:24px}
.label{padding:2px 6px;border-radius:6px;background:var(--red-back);color:var(--red-text);font:600 12px/20px ${mono}}
.message{margin:8px 0 24px;color:var(--red-text);font-size:16px;font-weight:500;line-height:24px;white-space:pre-wrap;overflow-wrap:anywhere}
.message.long{max-height:200px;overflow:hidden;margin-bottom:4px;mask-image:linear-gradient(#000 70%,transparent)}
.more{margin:0 0 20px;color:var(--soft);font-size:13px}
.box{margin-bottom:24px;border-radius:12px;background:var(--back2);box-shadow:inset 0 0 0 1px var(--line);overflow:hidden}
.where{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:44px;padding:0 9px 0 13px;font:13px/20px ${mono}}
.where span{overflow-wrap:anywhere}
.edit{display:flex;align-items:center;gap:6px;flex:none;height:28px;padding:0 11px;border-radius:8px;background:var(--back);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/20px ${sans}}
.edit:hover{background:var(--g1)}
.code{overflow-x:auto;margin:0;padding:12px 0;border-radius:12px;background:var(--back);box-shadow:inset 0 0 0 1px var(--line);font:13px/20px ${mono};white-space:pre}
.code div{width:max-content;min-width:100%;min-height:20px;padding:0 13px}
.code .bad{background:var(--red-line);box-shadow:inset 2px 0 0 var(--red-text)}
.code .add{background:var(--add-back);color:var(--add)}
.code .del{background:var(--red-back);color:var(--red-text)}
${['red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'grey'].map((name) => `.${name}{color:var(--a-${name})}`).join('')}
.stack{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:16px;font-weight:500}
.stack small{display:inline-block;min-width:22px;margin-left:8px;padding:0 6px;border-radius:11px;background:var(--g2);font-size:11px;text-align:center}
.stack button{display:flex;align-items:center;gap:6px;color:var(--soft);font-size:14px;font-weight:400}
.frame{margin-bottom:14px}
.frame div{display:flex;align-items:center;gap:8px;font:14px/20px ${mono}}
.frame p{color:var(--soft);font-size:13px;overflow-wrap:anywhere}
.frame.ignored{opacity:.6}
.frame .small{width:20px;height:20px;color:var(--soft)}
.cause{margin-top:24px;padding-top:20px;border-top:1px solid var(--line)}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`
