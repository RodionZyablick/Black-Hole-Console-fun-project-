(() => {
  'use strict';

  const W = 720;
  const H = 1280;
  const DURATION = 42;
  const TAU = Math.PI * 2;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const smooth = (a, b, value) => {
    const x = clamp((value - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
  const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
  const pulse = (t, at, width) => Math.exp(-Math.pow((t - at) / width, 2));
  const css = (color, alpha = 1) => 'rgba(' + color.join(',') + ',' + clamp(alpha) + ')';
  const rgb = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
  const GOLD = [255, 171, 77];
  const BLUE = [101, 211, 255];
  const PAPER = [232, 241, 255];

  function rng(seed) {
    return () => {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
      n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
  }

  const signed = r => 2 * r() - 1;
  const normal = r => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-7))) * Math.cos(TAU * r());

  function lattice(x, y, z) {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1597334677);
    n = Math.imul(n ^ n >>> 13, 1274126177);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }

  function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    x -= i;
    y -= j;
    z -= k;
    x *= x * (3 - 2 * x);
    y *= y * (3 - 2 * y);
    z *= z * (3 - 2 * z);
    return mix(
      mix(mix(lattice(i,j,k), lattice(i+1,j,k), x), mix(lattice(i,j+1,k), lattice(i+1,j+1,k), x), y),
      mix(mix(lattice(i,j,k+1), lattice(i+1,j,k+1), x), mix(lattice(i,j+1,k+1), lattice(i+1,j+1,k+1), x), y),
      z
    );
  }

  function fbm(x,y,z,levels = 5) {
    let result = 0, amplitude = 0.53;
    for (let i = 0; i < levels; i++) {
      result += amplitude * noise(x,y,z);
      x = x * 2.03 + 3.11;
      y = y * 2.03 + 7.71;
      z = z * 2.03 + 11.38;
      amplitude *= 0.49;
    }
    return result;
  }

  function disc(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  function glow(ctx, x, y, radius, color, alpha) {
    if (radius <= 0 || alpha <= 0.002) return;
    const gradient = ctx.createRadialGradient(x,y,0,x,y,radius);
    gradient.addColorStop(0, css(color,alpha));
    gradient.addColorStop(0.21, css(color,alpha * 0.54));
    gradient.addColorStop(0.61, css(color,alpha * 0.12));
    gradient.addColorStop(1, css(color,0));
    ctx.fillStyle = gradient;
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  }

  function line(ctx, x1, y1, x2, y2, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function tracked(ctx, content, x, y, size, space, font, fill, align = 'left') {
    ctx.font = size + 'px ' + font;
    ctx.fillStyle = fill;
    const glyphs = Array.from(content);
    const widths = glyphs.map(letter => ctx.measureText(letter).width);
    const total = widths.reduce((a, b) => a + b, 0) + (glyphs.length - 1) * space;
    if (align === 'right') x -= total;
    if (align === 'center') x -= total / 2;
    glyphs.forEach((letter, i) => {
      ctx.fillText(letter, x, y);
      x += widths[i] + space;
    });
  }

  const definitions = [
    { name:'ПЕЛАГИЯ', desc:'ОКЕАНИЧЕСКАЯ', rgb:[101,220,255], x:234, y:462, r:103, start:29.1, tilt:0.17, speed:0.10 },
    { name:'КРОНОС', desc:'ГАЗОВЫЙ ГИГАНТ', rgb:[255,203,139], x:461, y:716, r:131, start:30.2, tilt:-0.24, speed:-0.083 },
    { name:'ФЕРРА', desc:'КАМЕНИСТАЯ', rgb:[255,145,109], x:226, y:964, r:82, start:31.35, tilt:0.36, speed:0.13 },
  ];
  const phases = [
    { at:0, title:'СИГНАЛ', text:'ИЗ ШУМА ВОЗНИКАЕТ СТРУКТУРА', name:'СИГНАЛ', col:BLUE, size:66 },
    { at:4.15, title:'ГОРИЗОНТ', text:'ПОСЛЕДНИЙ СВЕТ НА КРАЮ ТЬМЫ', name:'ГОРИЗОНТ', col:GOLD, size:63 },
    { at:15.0, title:'СПИРАЛЬ', text:'ПОТОК МАТЕРИИ РАСКРЫВАЕТСЯ', name:'СПИРАЛЬ', col:[160,160,255], size:64 },
    { at:28.4, title:'ТРИ МИРА', text:'ИЗ ЗВЁЗДНОЙ ПЫЛИ', name:'АККРЕЦИЯ', col:BLUE, size:64 },
  ];

  function makeBackground(makeCanvas) {
    const canvas = makeCanvas(330, 587);
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(canvas.width,canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const u = x / canvas.width, v = y / canvas.height;
        const cloud = fbm(u*5.4+4,v*7.7+9,2.4);
        const dust = fbm(u*13.8,v*16.6,7.1,4);
        const ribbon = Math.exp(-Math.pow((u - (0.87 - v * 0.73 + 0.13*Math.sin(v*8))) / 0.28, 2));
        const violet = Math.exp(-((u-0.89)**2*7 + (v-0.65)**2*7));
        const mask = Math.pow(smooth(0.31,0.74,cloud),2) * ribbon * 1.65 + violet * smooth(0.44,0.73,dust)*0.3;
        const grain = lattice(x,y,422);
        const edge = clamp(1 - ((u - .49)**2 + (v - .5)**2) * 1.1);
        const k = (y * canvas.width + x) * 4;
        pixels.data[k] = 2 + 4*edge + 38*mask + grain * 2;
        pixels.data[k+1] = 3 + 6*edge + 48*mask + grain * 2;
        pixels.data[k+2] = 8 + 11*edge + 90*mask + grain * 3;
        pixels.data[k+3] = 255;
      }
    }
    ctx.putImageData(pixels,0,0);
    return canvas;
  }

  function makeStars() {
    const r = rng(4480);
    return Array.from({length:950}, () => ({
      x:r()*W, y:r()*H, z:r(), spin:r()*TAU, tint:Math.floor(r()*3), size:Math.pow(r(),7)*1.16+.20,
    }));
  }

  function drawSky(ctx, t, background, stars) {
    ctx.drawImage(background, -17 + 10*Math.sin(t*.09), -18 + 9*Math.cos(t*.065), W+34,H+36);
    const colors = [[156,181,226],[91,172,245],[236,176,154]];
    const warm = smooth(3,7,t)*(1-smooth(13.7,15.2,t));
    const blue = smooth(15.2,17.5,t)*(1-smooth(27,29,t));
    glow(ctx, 367, 611, 470, GOLD, warm*0.068);
    glow(ctx, 321+49*Math.sin(t*.27), 684, 540, [70,106,232], blue*0.14+0.065);
    for (const s of stars) {
      const drift = (s.z+.15) * (1.7 + 7*blue);
      const x = (s.x + W + drift * t) % W;
      const y = (s.y + H + drift * t * 0.42) % H;
      const alpha = (0.18 + 0.55*s.z) * (0.71 + 0.29*Math.sin(t*(0.8+s.z)+s.spin));
      ctx.fillStyle = css(colors[s.tint],alpha);
      const size = s.size * (1+blue*.2);
      ctx.fillRect(x, y, size, size);
      if (size > 1.17 && s.z > .63) {
        line(ctx,x-3,y+.4,x+3.5,y+.4,css(colors[s.tint],alpha*.48),.56);
        line(ctx,x+.4,y-2.9,x+.4,y+3.6,css(colors[s.tint],alpha*.48),.56);
      }
    }
  }

  function makeSignal() {
    const r = rng(85793);
    const glyphs = Array.from('01·:+=/<>#[]{}░▒▓ABCDEF');
    return Array.from({length:1880}, (_,i) => ({
      x:Math.floor(r()*67)*10.5 + 10, y:r()*890+219,
      ch:glyphs[Math.floor(r()*glyphs.length)], level:r(), phase:r()*TAU, speed:18+r()*66,
      angle:r()*TAU, rad:Math.pow(r(),0.63)*348+46, tone:i%5,
    }));
  }

  function drawSignal(ctx,t,items) {
    const settle = smooth(0.55,4.6,t);
    const show = smooth(0,0.95,t) * (1-smooth(3.8,5.8,t));
    if (show < .003) return;
    const colors = [[130,185,245],[184,219,255],[81,130,211],[166,134,222],[255,192,118]];
    ctx.font = '11px FilmMono, monospace';
    for (const p of items) {
      const angle = p.angle + t*(0.22 + 32/p.rad);
      const ex = 360 + Math.cos(angle)*p.rad;
      const ey = 641 + Math.sin(angle)*p.rad*.41;
      const startY = 225 + ((p.y-225 + p.speed*t) % 880);
      const x = mix(p.x,ex,settle) + Math.sin(t*3+p.phase)*3*(1-settle);
      const y = mix(startY,ey,settle);
      const scan = Math.exp(-Math.pow((startY-(293+t*169))/70,2));
      const envelope = smooth(215,315,startY)*(1-smooth(1015,1100,startY));
      const a = (p.level*.38+.13 + scan*.40) * envelope * show * (0.62+0.38*Math.sin(t*2.2+p.phase)**2);
      ctx.fillStyle = css(colors[p.tone],a);
      if (p.level > .31) ctx.fillText(p.ch,x,y);
      else ctx.fillRect(x,y,2,2+scan*4);
    }
    const sweep = smooth(.7,1.2,t)*(1-smooth(2.7,3.8,t));
    if(sweep > .01) {
      const y = 320+t*154;
      const bar = ctx.createLinearGradient(65,0,655,0);
      bar.addColorStop(0,css(BLUE,0));
      bar.addColorStop(.5,css(BLUE,sweep*.46));
      bar.addColorStop(1,css(BLUE,0));
      line(ctx,65,y,655,y,bar,.75);
    }
  }

  function makeAccretion() {
    const r = rng(301109);
    return Array.from({length:10700}, () => ({
      radius:1.055 + Math.pow(r(),1.29)*2.46,
      angle:r()*TAU, lift:normal(r)*.055, seed:r(), mass:r(), twinkle:r()*TAU,
    }));
  }

  function drawAccretion(ctx,t,items) {
    const emerge = smooth(2.0,5.9,t);
    const vanish = smooth(12.7,15.05,t);
    const visibility = emerge*(1-smooth(14.83,15.23,t));
    if (visibility < .005) return;
    const x = 360 + 9*Math.sin(t*.45)*emerge, y = 648 + 9*Math.sin(t*.31);
    const r = (31+80*emerge+12*Math.sin(t*.63)*emerge) * (1 - .91*easeOut(vanish));
    const diskX = 1.0 + .12*Math.sin(t*.33);
    const diskY = .31+.085*Math.sin(t*.42);
    const turn = -.18 + .20*Math.sin(t*.24);
    const diskExtent = (r * (1+1.7*vanish) + 6);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(turn);

    glow(ctx,0,0,r*3.85,[173,65,43],visibility*.18);
    glow(ctx,-r*.79,-r*.60,r*2.62,[255,149,55],visibility*.23);
    glow(ctx,-r*.91,r*.28,r*1.58,[255,204,117],visibility*.20);
    glow(ctx,r*1.08,r*.49,r*2.3,[182,57,112],visibility*.22);
    const mapX = (p,a) => Math.cos(a)*p.radius*diskExtent*diskX;
    const mapY = (p,a) => {
      const front = Math.sin(a);
      const bend = r * (front < 0 ? -1.20 : .16) * Math.pow(Math.abs(front),2) *
        (1-smooth(1.10,2.7,p.radius));
      const ridge = Math.sin(p.radius*20 + a*3 - t*.9)*.028 * r;
      return front*p.radius*diskExtent*diskY + bend + p.lift*diskExtent + ridge;
    };
    const colors = [[108,33,89],[192,61,82],[226,86,41],[255,127,49],[255,174,70],[255,217,119],[255,239,192]];
    const faint = [0.11,0.18,0.28,0.40,0.58,0.77];
    const inks = colors.map(col=>faint.map(a=>css(col,a*visibility)));

    for (let band=0; band<32; band++) {
      const rp = 1.11+band*.071;
      const obj = {radius:rp,lift:0};
      const hue = colors[Math.max(0,6-Math.floor(band/4.8))];
      const strength = visibility*(.080+.045*Math.sin(t*1.6+band*.62)**2);
      const fire = ctx.createLinearGradient(-r*2.5,0,r*2.5,0);
      fire.addColorStop(0,css(hue,strength*.20));
      fire.addColorStop(.31,css(hue,strength*1.35));
      fire.addColorStop(.49,css(hue,strength));
      fire.addColorStop(.75,css(hue,strength*.48));
      fire.addColorStop(1,css(hue,strength*.24));
      ctx.lineWidth = 1.4+2.0*Math.sin(band*.61)**2;
      ctx.strokeStyle = fire;
      ctx.beginPath();
      for (let j=0; j<=94; j++) {
        const a = Math.PI+Math.PI*j/94;
        const wave = Math.sin(a*4-band*.45+t*.62)*(rp-1)*1.6;
        const px=mapX(obj,a), py=mapY(obj,a)+wave;
        if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      ctx.stroke();
    }

    function dust(frontPass) {
      for (const p of items) {
        const a = p.angle + t * (1.19 / Math.pow(p.radius,.83)) + vanish*p.radius*1.4;
        const front = Math.sin(a)>0;
        if (front !== frontPass) continue;
        const px = mapX(p,a), py = mapY(p,a);
        if (Math.abs(px)>552) continue;
        const filament = 0.55+0.45*Math.sin(p.radius*22+a*3.4-t*.98);
        const hot = clamp((3.55-p.radius)*2.47+p.seed*.9+(Math.cos(a+1.05))*.62,0,6.97);
        const approaching = Math.max(0,-Math.cos(a));
        const boost = approaching * (front ? .51 : .23);
        const lum = Math.floor(clamp((p.mass*.57 + filament*.31 + boost)*6,0,5.98));
        ctx.fillStyle = inks[Math.floor(hot)][lum];
        const size=(.40+p.mass*p.mass*1.65+boost)*(0.59+emerge*.48);
        ctx.fillRect(px,py,size+(p.mass>.94 ? p.radius*.86 : 0),size*.79);
      }
    }
    dust(false);

    const throat = r*.905;
    const corona = ctx.createRadialGradient(0,0,throat*.86,0,0,r*1.27);
    corona.addColorStop(0,css(GOLD,0));
    corona.addColorStop(.30,css([255,196,113],visibility*.38));
    corona.addColorStop(.39,css([255,235,181],visibility*.41));
    corona.addColorStop(.48,css([255,117,40],visibility*.17));
    corona.addColorStop(1,css([255,78,64],0));
    ctx.fillStyle = corona;
    disc(ctx,0,0,r*1.27);
    ctx.fillStyle = css([1,1,5], visibility);
    disc(ctx,0,0,throat);
    ctx.lineWidth=1.65;
    const rim = ctx.createLinearGradient(-throat,0,throat,0);
    rim.addColorStop(0,css([255,227,164],visibility));
    rim.addColorStop(.52,css([255,240,200],visibility*.92));
    rim.addColorStop(1,css([207,108,149],visibility*.55));
    ctx.strokeStyle=rim;
    ctx.beginPath();
    ctx.arc(0,0,throat+.55,Math.PI*.89,TAU*1.045);
    ctx.stroke();

    for (let band=0; band<21; band++) {
      const obj={radius:1.10+band*.083,lift:.01};
      const col=colors[Math.max(1,6-Math.floor(band/3.7))];
      ctx.strokeStyle=css(col,visibility*(.085+.079*Math.sin(band*.71+t*.94)**2));
      ctx.lineWidth=1.2+1.65*Math.cos(band*.71)**2;
      ctx.beginPath();
      for(let j=0;j<=81;j++) {
        const a=Math.PI*j/81;
        const px=mapX(obj,a),py=mapY(obj,a)+Math.sin(a*5+band*.33-t)*band*.11;
        if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      ctx.stroke();
    }
    dust(true);

    if (vanish > .02) {
      for (let i=0; i<3; i++) {
        ctx.strokeStyle=css([255,188,94],emerge*vanish*(1-vanish)*.55);
        ctx.lineWidth=.85;
        ctx.beginPath();
        ctx.ellipse(0,0,r+36*vanish+i*11, r+34*vanish+i*11,0,t*.8+i, t*.8+i+1.2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function makeSpiral() {
    const r = rng(52619);
    return Array.from({length:8050}, (_,i) => ({
      arm:i%3, r:Math.pow(r(),.67)*424+9, scatter:normal(r), offset:signed(r), z:normal(r),
      power:r(), angle:r()*TAU, delay:r()*.8, blip:r(), shell:r(), height:signed(r),
    }));
  }

  const spiralColors = [
    [[57,109,216],[94,186,255],[162,228,255],[222,251,255]],
    [[100,69,208],[175,116,255],[228,166,255],[251,219,255]],
    [[165,80,116],[236,127,145],[255,187,146],[255,231,193]],
  ];

  function makeTerminalLayout(canvas) {
    const height = W * canvas.height / canvas.width;
    const portrait = smooth(560, 890, height);
    const center = mix(644, 678, portrait);
    const compact = Math.min(1, height / 340);
    const positions = [[131,584,87],[368,673,103],[614,599,70]];
    return {
      height, center,
      galaxyFit: Math.min(1, height / 615),
      worlds: positions.map(([x, y, radius], i) => ({
        x: mix(x, definitions[i].x, portrait),
        y: mix(center + (y-644)*compact, definitions[i].y, portrait),
        r: mix(radius*compact, definitions[i].r, portrait),
      })),
    };
  }

  function planetPose(i,t,layout) {
    const definition = definitions[i];
    const d = layout ? layout.worlds[i] : definition;
    const originY = layout ? layout.center : 697;
    const set = smooth(29.3,36.6,t-.3*i);
    const scale = .74 + .26*set;
    return {
      x:mix(360+(d.x-360)*.69,d.x,set)+Math.sin(t*.56+i)*3.2,
      y:mix(originY+(d.y-originY)*.63,d.y,set)+Math.cos(t*.48+i)*4.8,
      r:d.r*scale,
      progress:smooth(definition.start+.61,definition.start+3.38,t),
    };
  }

  function drawGalaxy(ctx,t,items,layout) {
    const time = t - 15.15;
    if (time < -.2 || t > 38.4) return;
    const launch = smooth(-.1,1.5,time);
    const gain = smooth(-.18,.54,time);
    const expansion = easeOut(smooth(-.12,2.2,time));
    const assemble = smooth(27.1,29.1,t);
    const fit = layout ? layout.galaxyFit : 1;
    const screenY = (layout ? layout.center : 639) + 26*Math.sin(time*.28)*fit;
    const screenX = 360 + 18*Math.sin(time*.37);
    const twist = -2.55 + .335*time + .38*Math.sin(time*.39);
    const tip = .64 + .26*Math.sin(time*.33-.35);
    const tilt = -.47+.30*Math.sin(time*.21);
    const xTilt = Math.cos(tilt), yTilt = Math.sin(tilt);
    const poses = definitions.map((_,i)=>planetPose(i,t,layout));
    const fade = 1-smooth(28.0,31.5,t);
    glow(ctx,screenX,screenY,340*fit,[94,102,251],launch*.2*fade);
    glow(ctx,screenX,screenY,170*fit,[113,159,255],launch*.27*fade);
    glow(ctx,screenX,screenY,53*fit,[220,221,255],launch*.49*fade);
    if (fade>.018) {
      for (let arm=0;arm<3;arm++) {
        for(let j=0;j<26;j++) {
          const rr=24 + j*14;
          const a=twist+arm*TAU/3+rr*.0121+.13*Math.sin(j*1.3+arm*4);
          const radius=rr*expansion*(1+.11*Math.sin(time*.87+rr*.018+.4))*fit;
          const depth=Math.sin(a)*radius;
          const perspective=1+depth*.00050*(1-tip);
          const xx=Math.cos(a)*radius*perspective, yy=depth*tip*perspective;
          const color=spiralColors[arm][j%5===0 ? 2 : 1];
          const falloff=1-smooth(257,388,rr);
          glow(ctx,screenX+xx*xTilt-yy*yTilt,screenY+xx*yTilt+yy*xTilt,
            (22+rr*.14)*expansion*fit,color,(.035+.125*Math.sin(j*.88+arm*3)**4)*gain*fade*falloff);
        }
      }
    }
    const brushes = spiralColors.map(arm => arm.map(col =>
      [.12,.22,.33,.46,.60,.79,.98].map(a=>css(col,a*gain))));
    for(const p of items) {
      const a = p.arm*TAU/3 + twist + .0121*p.r +
        p.scatter*(.135 + .00035*p.r) + (1-launch)*(p.angle-2.8)*.6;
      const radius = p.r * (expansion*(1+.11*Math.sin(time*.87+p.r*.018+p.delay))+.062)*fit;
      const depth = Math.sin(a)*radius;
      const persp = 1+depth*.00050*(1-tip);
      const gx = Math.cos(a)*radius*persp;
      const gy = (depth*tip + p.z*(9+p.r*.034)*fit)*persp;
      let x = screenX + gx*xTilt - gy*yTilt;
      let y = screenY + gx*yTilt + gy*xTilt;
      let alpha = 1;
      if (assemble > 0) {
        const pose=poses[p.arm], model=definitions[p.arm];
        const turn=smooth(27.3+p.delay,31.7+p.delay+p.arm*.45,t);
        const form=smooth(model.start+p.delay,model.start+3.6+p.delay,t);
        const spiral=t*(1.41+p.arm*.16)+p.angle+4.2*form;
        const velocity=Math.pow(1-form,1.94);
        const shell = Math.sqrt(1-p.height*p.height)*p.shell + (1-p.shell)*.88;
        const or=p.r*(.56+.09*p.arm)*velocity + pose.r*(.29+.74*form)*shell;
        const py=Math.sin(spiral) * or * mix(.67,1,form);
        const px=Math.cos(spiral) * or;
        const spread=8+40*velocity;
        let tx=pose.x+px*Math.cos(model.tilt)-py*Math.sin(model.tilt);
        let ty=pose.y+px*Math.sin(model.tilt)+py*Math.cos(model.tilt)+p.z*spread*.36;
        if(p.blip < .115 && form > .55) {
          const drift=p.r*.083+(t-model.start-2)*5.6;
          tx+=Math.cos(p.angle)*drift;
          ty+=Math.sin(p.angle)*drift;
        }
        x=mix(x,tx,turn);
        y=mix(y,ty,turn);
        const behind = Math.sin(spiral)<-.25;
        if (behind && form>.4 && (x-pose.x)**2+(y-pose.y)**2<(pose.r*pose.progress)**2) continue;
        alpha=1-smooth(.44,.996,form)*(p.blip<.13 ? .73 : .98);
        alpha*=1-smooth(36.0,38.4,t);
        if (alpha < .03) continue;
      }
      if(x<0 || x>W || y<245 || y>1125)continue;
      const beat = .50+.50*Math.sin(t*(1+p.power)+p.angle);
      const level = Math.floor(clamp((p.power*.66+beat*.2+.10)*alpha*7,0,6.8));
      if(alpha < .15 && p.power < .77)continue;
      const colors = brushes[p.arm];
      const tone = Math.floor(clamp(p.power*3.7+(1-launch)*.45,0,3.9));
      ctx.fillStyle = colors[tone][level];
      const size=.52+Math.pow(p.power,3.8)*2.29;
      if(p.blip>.97 && p.power>.75) {
        ctx.fillRect(x-size*2.3,y,size*5.1,.65);
        ctx.fillRect(x,y-size*1.4,.65,size*3.2);
      }
      ctx.fillRect(x,y,size*(1+2.6*(1-launch)),size);
    }

    if(t<17.9) {
      const burst=smooth(14.98,15.28,t)*(1-smooth(15.43,17.85,t));
      const radius=(12+370*easeOut(smooth(15.02,17.9,t)))*fit;
      const flash=pulse(t,15.24,.175);
      glow(ctx,screenX,screenY,196,[195,208,255],flash*.82);
      glow(ctx,screenX,screenY,46,[247,244,255],flash);
      ctx.save();
      ctx.translate(screenX,screenY);
      ctx.rotate(tilt);
      for(let i=0;i<3;i++) {
        ctx.strokeStyle=css(spiralColors[i][3],burst*(.57-i*.14));
        ctx.lineWidth=1.6-i*.31;
        ctx.beginPath();
        ctx.ellipse(0,0,radius*.78+i*13,(radius*.78+i*13)*.61,0,0,TAU);
        ctx.stroke();
      }
      line(ctx,-320,0,320,0,css([175,202,255],flash*.42),.9);
      ctx.restore();
    }
  }

  function stops(values, scale) {
    const i = Math.floor(clamp(scale,0,.999999)*(values.length-1));
    return rgb(values[i], values[i+1], clamp(scale,0,.999999)*(values.length-1)-i);
  }

  function makeTexture(index) {
    const w = 896, h = 448;
    const data = new Uint8ClampedArray(w*h*4);
    const xz = Array.from({length:w}, (_,i) => [Math.cos(TAU*i/w),Math.sin(TAU*i/w)]);
    const random = rng(9182);
    const craters = Array.from({length:94},() => {
      const y=signed(random), a=random()*TAU, r=Math.sqrt(1-y*y);
      return [r*Math.cos(a),y,r*Math.sin(a),.009+random()**3*.13,random()];
    });
    for (let j = 0; j < h; j++) {
      const phi=Math.PI*(j/(h-1)-.5);
      const cy=Math.sin(phi), sz=Math.cos(phi);
      for (let i = 0; i < w; i++) {
        const cx=xz[i][0]*sz, cz=xz[i][1]*sz;
        const x=cx*3.77+9, y=cy*3.77+7, z=cz*3.77+index*2.6;
        const warp=fbm(x+3.4,y-1.9,z+8.2,4)-.48;
        const rugged=fbm(x*2.93-3,y*2.93+9,z*2.93+cy,6);
        let color, cloud=0;

        if (index === 0) {
          const land=fbm(x+warp*2.9,y+warp*2.3,z+warp*3.15,6);
          const shore=smooth(.423,.474,land);
          const sand=smooth(.473,.494,land);
          const elevation=smooth(.51,.70,land+(rugged-.45)*.37);
          const ocean=rgb([6,28,71],[13,123,148],.22*warp+.46*smooth(.35,.62,rugged));
          const beach=rgb([13,105,111],[177,153,99],smooth(.445,.485,land));
          const inland=stops([[26,69,47],[55,102,70],[111,120,77],[164,146,120],[224,214,186]],
            elevation*.9 + smooth(.66,.97,Math.abs(cy))*.16);
          color=rgb(rgb(ocean,beach,shore*.77),inland,sand);
          const bands=fbm(x*1.5+warp*6.1,y*2.7+warp*4.8,z*1.5+warp*3.5,7);
          cloud=.83*smooth(.47,.685,bands) + .25*smooth(.78,.97,Math.abs(cy))*smooth(.34,.73,rugged);
        } else if (index === 1) {
          const wind=fbm(cx*3+14,cy*17+9,cz*3-20,5);
          const band=smooth(-.95,.94,Math.sin(cy*40+4.8*(wind-.5)+.52*Math.sin(cy*121)));
          const finer=.5+.5*Math.sin(cy*216+wind*21+rugged*6);
          const equator=Math.exp(-Math.pow((cy+.045)/.30,2));
          const stormDist=Math.sqrt(((cx-.74)**2+(cz-.63)**2)*2.0 + (cy-.13)**2*20);
          const storm=Math.exp(-(stormDist**2)*9.5);
          const whorl=.5+.5*Math.cos(stormDist*38 + 2.3*Math.atan2(cy-.13,cx-.74));
          const intensity=clamp(.26*band+.32*wind+.18*finer+.27*equator + storm*(whorl-.43)*.48);
          color=stops([[53,38,48],[94,59,52],[153,94,69],[200,137,86],[231,176,127],[253,221,176]], intensity);
          color=rgb(color,[218,108,70],storm*(.25+whorl*.41));
          cloud=0.10*smooth(.62,.92,band) + .04*finer;
        } else {
          const plateau=fbm(x+.92*warp,y-2.8*warp,z+1.5*warp,5);
          let relief=0;
          for (const c of craters) {
            const dist=1-cx*c[0]-cy*c[1]-cz*c[2];
            const cr=c[3]*c[3];
            if (dist < cr*.71) {
              const r=Math.sqrt(Math.max(0,dist*2))/c[3];
              const rim=Math.exp(-Math.pow((r-.88)*12,2));
              const bowl=1-smooth(.51,.85,r);
              relief+=(rim*.25-bowl*.30)*(c[4]*.58+.4);
              relief+=(cy-c[1])/c[3]*bowl*.15;
            }
          }
          const veins=1-Math.abs(2*fbm(x*4+warp*8,y*4,z*4,6)-1);
          const colorValue=clamp(.44*plateau + .54*rugged + relief + .10*veins+.19*smooth(.45,.63,plateau));
          color=stops([[42,27,34],[78,42,40],[131,57,44],[179,82,51],[210,119,75],[222,163,115]],colorValue);
        }
        const k=(j*w+i)*4;
        const grain=(lattice(i,j,862+index)-.5)*7 + (rugged-.48)*12;
        data[k]=color[0]+grain;
        data[k+1]=color[1]+grain;
        data[k+2]=color[2]+grain;
        data[k+3]=cloud*255;
      }
    }
    return {data,w,h};
  }

  function ringShadow(x,y,z) {
    const normalX=.292, normalY=.910, normalZ=-.29;
    const lightX=-.53, lightY=-.65, lightZ=.54;
    const ray=(normalX*x+normalY*y+normalZ*z) /
      -(normalX*lightX+normalY*lightY+normalZ*lightZ);
    if(ray<=0) return 0;
    const radius=Math.hypot(x+ray*lightX,y+ray*lightY,z+ray*lightZ);
    const cover=smooth(1.18,1.35,radius)*(1-smooth(1.95,2.12,radius));
    return cover*(.63-.21*pulse(radius,1.78,.045));
  }

  function makeGlobe(index, makeCanvas) {
    const d=definitions[index];
    const diameter = [278,344,224][index];
    const canvas=makeCanvas(diameter,diameter), ctx=canvas.getContext('2d');
    const pixels=ctx.createImageData(diameter,diameter);
    const tex=makeTexture(index);
    const samples=[];
    const tiltSin=Math.sin(d.tilt),tiltCos=Math.cos(d.tilt);
    const radius=diameter*.456;
    for(let j=0;j<diameter;j++){
      for(let i=0;i<diameter;i++){
        const x=(i+.5-diameter/2)/radius, y=(j+.5-diameter/2)/radius;
        const r=Math.sqrt(x*x+y*y);
        if(r>1.097) continue;
        const k=(j*diameter+i)*4;
        if(r>=1.0){
          const air=Math.exp(-(r-1)*61)*(.25+.68*smooth(-.37,.7,-x*.50-y*.70));
          pixels.data[k]=d.rgb[0];
          pixels.data[k+1]=d.rgb[1];
          pixels.data[k+2]=d.rgb[2];
          pixels.data[k+3]=air*(index===2 ? 84 : 198);
          continue;
        }
        const z=Math.sqrt(Math.max(0,1-r*r));
        const rx=x*tiltCos+y*tiltSin;
        const ry=-x*tiltSin+y*tiltCos;
        const u=(Math.atan2(z,rx)/TAU+.5)*tex.w;
        const v=(Math.asin(clamp(ry,-1,1))/Math.PI+.5)*(tex.h-1);
        const lit=-.53*x-.65*y+.54*z;
        const illum=(smooth(-.10,.23,lit)*.18 + .82*Math.pow(Math.max(0,lit),.66)+.098) *
          (index===0 ? 1.05 : 1.12);
        const spec=index===0 ? Math.pow(Math.max(0,-.33*x-.34*y+.88*z),35)*.46 : 0;
        const rim=Math.pow(1-z,2.31)*smooth(-.58,.55,lit)*[.70,.42,.21][index];
        const dark=1-smooth(-.16,.46,lit);
        const shadow=index===1 ? ringShadow(x,y,z) : 0;
        pixels.data[k+3]=Math.round(255*smooth(1,1-1.45/radius,r));
        samples.push(k,u,Math.floor(v)*tex.w,illum,spec,rim,dark,shadow);
      }
    }
    return {canvas,ctx,pixels,tex,samples:new Float32Array(samples),radius};
  }

  function updateGlobe(globe,index,t) {
    const d=definitions[index];
    const {ctx,pixels,tex,samples}=globe;
    const output=pixels.data;
    const spin=(((t-29)*d.speed*tex.w/TAU + [309,235,278][index]) % tex.w + tex.w) % tex.w;
    const cloudSpin = index===0 ? (spin+(t-28)*4.1+tex.w) % tex.w : spin;
    const ringGrowth=index===1 ? smooth(d.start+1.42,d.start+4.15,t) : 0;
    for(let i=0;i<samples.length;i+=8) {
      const k=samples[i], u=samples[i+1], row=samples[i+2];
      const lum=samples[i+3]*(1-ringGrowth*samples[i+7]);
      const surface=4*(row+(Math.floor(u+spin) % tex.w));
      const cloud=4*(row+(Math.floor(u+cloudSpin) % tex.w));
      const vapor=tex.data[cloud+3]/255;
      const spec=samples[i+4]*(1-vapor);
      const rim=samples[i+5], dark=samples[i+6];
      output[k]=(tex.data[surface]*(1-vapor)+vapor*(index===0?227:243))*lum + spec*166 + rim*d.rgb[0]+dark*4;
      output[k+1]=(tex.data[surface+1]*(1-vapor)+vapor*(index===0?235:218))*lum + spec*214 + rim*d.rgb[1]+dark*6;
      output[k+2]=(tex.data[surface+2]*(1-vapor)+vapor*(index===0?243:187))*lum + spec*243 + rim*d.rgb[2]+dark*11;
    }
    ctx.putImageData(pixels,0,0);
  }

  function rings(ctx, t, pose, front) {
    const d=definitions[1];
    const growth=smooth(d.start+1.42,d.start+4.15,t);
    if(growth<=.002) return;
    const r=pose.r;
    const random=rng(442);
    const angle=-.31 + .053*Math.sin(t*.40);
    const height=.29+.026*Math.sin(t*.49+1);
    ctx.save();
    ctx.translate(pose.x,pose.y);
    ctx.rotate(angle);
    for(let i=0;i<70;i++) {
      const randomR=random(), colorSeed=random();
      const f=i/69;
      const band=1.19 + f*.91;
      const cassini=1-.85*Math.exp(-Math.pow((f-.65)/.036,2));
      const a=(.12+.58*randomR**1.6)*cassini*(.62+.38*Math.sin(f*19)**2)*growth;
      const rad=r*mix(1.23,band,growth);
      const color=rgb([160,109,83],[255,227,173],colorSeed);
      const shade=ctx.createLinearGradient(-rad,0,rad,0);
      shade.addColorStop(0,css(color,a*(front?1:.87)));
      shade.addColorStop(.47,css(color,a*.88));
      shade.addColorStop(.73,css(color,a*(front?.50:.15)));
      shade.addColorStop(1,css(color,a*.53));
      ctx.strokeStyle=shade;
      ctx.lineWidth=.43+randomR*1.5;
      ctx.beginPath();
      ctx.ellipse(0,0,rad,rad*height,0,front?0:Math.PI,front?Math.PI:TAU);
      ctx.stroke();
    }
    for (let i=0;i<185;i++){
      const start=random()*Math.PI;
      const rad=r*(1.14+random()*.99)*(.84+.16*growth);
      const a=(start+(front?0:Math.PI)+t*(.10+random()*.08))%TAU;
      const size=.4+random()*1.23;
      if ((a<Math.PI)!==front) continue;
      const light=(.28+.72*Math.max(0,-Math.cos(a)))*growth;
      ctx.fillStyle=css([244,205,155],light*.73);
      ctx.fillRect(Math.cos(a)*rad,Math.sin(a)*rad*height,size,size*.62);
    }
    ctx.restore();
  }

  function drawLattice(ctx,t,pose,i) {
    const d=definitions[i];
    const p=pose.progress;
    const scan=smooth(d.start,d.start+.86,t)*(1-smooth(.54,.93,p));
    if(scan<.003) return;
    const r=pose.r*(.40+.63*easeOut(p));
    ctx.save();
    ctx.translate(pose.x,pose.y);
    ctx.rotate(d.tilt);
    ctx.lineWidth=.7;
    ctx.strokeStyle=css(d.rgb,scan*.49);
    ctx.beginPath();
    ctx.arc(0,0,r,0,TAU);
    for(let k=-2;k<=2;k++){
      const offset=k*r*.275;
      ctx.moveTo(Math.sqrt(r*r-offset*offset),offset);
      ctx.ellipse(0,offset,Math.sqrt(r*r-offset*offset),Math.sqrt(r*r-offset*offset)*.14,0,0,TAU);
    }
    for(let k=0;k<4;k++){
      const size=Math.max(1.01, Math.abs(Math.cos(t*.91+k*Math.PI/4)*r));
      ctx.moveTo(size,0);
      ctx.ellipse(0,0,size,r,0,0,TAU);
    }
    ctx.stroke();
    const scanY=r*mix(-.84,.85,smooth(d.start+.67,d.start+2.92,t));
    const scanW=Math.sqrt(r*r-scanY*scanY);
    line(ctx,-scanW,scanY,scanW,scanY,css(d.rgb,scan*.75),.7);
    ctx.restore();
  }

  function drawWorlds(ctx,t,globes,makeCanvas,layout) {
    if(t<28.4) return;
    for(let i=0;i<definitions.length;i++){
      const d=definitions[i], pose=planetPose(i,t,layout);
      const p=pose.progress;
      glow(ctx,pose.x,pose.y,pose.r*2.23,d.rgb,
        smooth(d.start-.54,d.start+.72,t)*(.097+.08*pulse(t,d.start+2.20,.61)));
      if(i===1)rings(ctx,t,pose,false);
      if(p>.012) {
        if(!globes[i])globes[i]=makeGlobe(i, makeCanvas);
        const globe=globes[i];
        updateGlobe(globe,i,t);
        const rr=globe.canvas.width/globe.radius * pose.r*(.21+.79*easeOut(p));
        ctx.globalAlpha=smooth(.01,.75,p);
        ctx.drawImage(globe.canvas,pose.x-rr/2,pose.y-rr/2,rr,rr);
        ctx.globalAlpha=1;
      }
      if(i===1)rings(ctx,t,pose,true);
      drawLattice(ctx,t,pose,i);
      const ignition=smooth(d.start+.63,d.start+1.42,t)*(1-smooth(d.start+1.63,d.start+3.49,t));
      if(ignition>.005){
        const rr=pose.r*(.29+.76*easeOut(smooth(d.start+.65,d.start+2.9,t)));
        ctx.strokeStyle=css(d.rgb,ignition*.58);
        ctx.lineWidth=.9;
        ctx.beginPath();
        ctx.arc(pose.x,pose.y,rr,-2.63,t*1.4);
        ctx.stroke();
        glow(ctx,pose.x,pose.y,pose.r*1.55,d.rgb,ignition*.21);
      }
    }
  }

  function warmMoon(ctx, t) {
    const appear=smooth(34.6,37.1,t);
    if(appear<=.001) return;
    const x=500+13*Math.sin(t*.41);
    const y=912+7*Math.cos(t*.52);
    glow(ctx,x,y,27,[233,186,152],appear*.25);
    const sheen=ctx.createRadialGradient(x-4,y-5,1,x,y,13);
    sheen.addColorStop(0,css([241,211,178],appear));
    sheen.addColorStop(.60,css([137,119,126],appear));
    sheen.addColorStop(1,css([18,20,38],appear));
    ctx.fillStyle=sheen;
    disc(ctx,x,y,12.7);
  }

  function drawLabels(ctx,t) {
    const alphas=definitions.map((d,i)=>smooth(33.7+i*.91,34.7+i*.91,t));
    for(let i=0;i<definitions.length;i++){
      if(alphas[i]<.005)continue;
      const d=definitions[i], p=planetPose(i,t), a=alphas[i];
      const label=[[414,420],[55,805],[401,983]][i];
      const x=label[0]+(1-a)*(i===1?-9:9),y=label[1];
      const px=p.x+(i===1?-.76:.86)*p.r;
      const py=p.y+(i===1?.68:(i===0?-.41:.44))*p.r;
      const lineX=i===1?x+137:x-19;
      const bendX=i===1?lineX+40:lineX-38;
      const tipY=y-17;
      line(ctx,px,py,bendX,tipY,css(d.rgb,a*.51),.75);
      line(ctx,bendX,tipY,lineX,tipY,css(d.rgb,a*.51),.75);
      ctx.fillStyle=css(d.rgb,a*.95);
      disc(ctx,px,py,2.1);
      tracked(ctx,'0'+(i+1),x,y-23,10,2,'FilmMono, monospace',css(d.rgb,a*.95));
      tracked(ctx,d.name,x,y+2,24,2.5,'FilmDisplay, sans-serif',css(PAPER,a*.96));
      tracked(ctx,d.desc,x,y+23,10,1.34,'FilmMono, monospace',css(PAPER,a*.67));
    }
  }

  function timecode(t) {
    const frame = Math.floor(t*30 + 1e-8);
    const sec = String(Math.floor(frame/30)).padStart(2,'0');
    const sub = String(frame%30).padStart(2,'0');
    return '00:'+sec+':'+sub;
  }

  function drawFrame(ctx,t) {
    let id=0;
    while(id<phases.length-1 && t>=phases[id+1].at)id++;
    const phase=phases[id], next=phases[id+1];
    const age=t-phase.at;
    const envelope=(.22+.78*smooth(0,.66,age))*(next?(.16+.84*smooth(0,.51,next.at-t)):1);
    line(ctx,52,82,668,82,css(PAPER,.24),.75);
    line(ctx,52,81.5,95,81.5,css(phase.col,.91),1.5);
    ctx.fillStyle=css(phase.col,.93);
    ctx.fillRect(53,49,6,6);
    tracked(ctx,'ИЗ ПЫЛИ',75,57,13,3.35,'FilmMono, monospace',css(PAPER,.92));
    tracked(ctx,timecode(t),667,57,11,1.95,'FilmMono, monospace',css(PAPER,.57),'right');

    const shift=(1-smooth(0,.69,age))*14;
    tracked(ctx,'0'+(id+1)+' / 04',54,155+shift*.5,12,2.7,'FilmMono, monospace',css(phase.col,envelope*.88));
    tracked(ctx,phase.title,50,223+shift,phase.size,3.2,'FilmDisplay, sans-serif',css(PAPER,envelope));
    line(ctx,53,250,106,250,css(phase.col,envelope*.74),1.2);
    line(ctx,112,250,145,250,css(phase.col,envelope*.24),.85);

    const footShade=ctx.createLinearGradient(0,1056,0,1280);
    footShade.addColorStop(0,css([4,6,13],0));
    footShade.addColorStop(.72,css([4,6,13],.69));
    footShade.addColorStop(1,css([4,6,13],.94));
    ctx.fillStyle=footShade;
    ctx.fillRect(0,1056,W,224);
    tracked(ctx,phase.text,54,1134,12.4,2.1,'FilmMono, monospace',css(PAPER,envelope*.71));

    const width=615, y=1172, x0=53;
    line(ctx,x0,y,x0+width,y,css(PAPER,.24),.8);
    const mark=x0+width*(t/DURATION);
    line(ctx,x0,y,mark,y,css(phase.col,.68),1.22);
    ctx.fillStyle=css(phase.col,.98);
    ctx.fillRect(mark-1.25,y-3,2.5,6);
    for(let i=0;i<phases.length;i++){
      const step=phases[i];
      const x=[54,178,345,534][i];
      const tick=x0+step.at/DURATION*width;
      line(ctx,tick,y-2,tick,y+3,css(i<=id?phase.col:PAPER,i<=id?.64:.37),.7);
      tracked(ctx,'0'+(i+1),x,1204,8.8,1.5,'FilmMono, monospace',css(i===id?phase.col:PAPER,i===id?.92:.39));
      tracked(ctx,step.name,x,1223,11.2,1.30,'FilmMono, monospace',css(PAPER,i===id?.91:.43));
    }

    for (const x of [28,692]) {
      line(ctx,x,302,x,1104,css(PAPER,.095),.65);
      for(let i=0;i<17;i++){
        const size=i%4===0?7:3.5;
        const dir=x<100?1:-1;
        line(ctx,x,318+i*47,x+size*dir,318+i*47,css(PAPER,i%4===0?.27:.14),.65);
      }
    }
  }

  function createFilm(canvas, makeCanvas, { terminal = false } = {}) {
    const background=makeBackground(makeCanvas);
    const stars=makeStars(), signal=makeSignal(), disk=makeAccretion(), galaxy=makeSpiral();
    const globes=[];
    let layout;
    let previousWidth;
    let previousHeight;
    function render(t, hold = 0) {
      const ctx=canvas.getContext('2d',{alpha:false});
      t=clamp(t,0,DURATION);
      const visualTime=t+Math.max(hold,0);
      if(terminal && (canvas.width!==previousWidth || canvas.height!==previousHeight)) {
        layout=makeTerminalLayout(canvas);
        previousWidth=canvas.width;
        previousHeight=canvas.height;
      }
      const height=layout ? layout.height : H;
      const top=layout ? layout.center-height/2 : 0;
      ctx.setTransform(canvas.width/W,0,0,canvas.height/height,0,-top*canvas.height/height);
      ctx.globalAlpha=1;
      drawSky(ctx,visualTime,background,stars);
      drawSignal(ctx,t,signal);
      ctx.save();
      if(layout && height < 408) {
        const factor=.42+.58*height/408;
        ctx.translate(360,648);
        ctx.scale(factor,factor);
        ctx.translate(-360,-648);
      }
      drawAccretion(ctx,t,disk);
      ctx.restore();
      drawWorlds(ctx,visualTime,globes,makeCanvas,layout);
      drawGalaxy(ctx,t,galaxy,layout);
      if (!terminal) {
        warmMoon(ctx,visualTime);
        drawLabels(ctx,visualTime);
        drawFrame(ctx,t);
      }
    }
    render.prepare = () => definitions.forEach((_,i) => {
      if (!globes[i]) globes[i]=makeGlobe(i,makeCanvas);
    });
    return render;
  }

  const film = {createFilm,DURATION,W,H,phases,makeTexture,definitions};
  if(typeof module!=='undefined' && module.exports)module.exports=film;
  else globalThis.StarFilm=film;
})();
