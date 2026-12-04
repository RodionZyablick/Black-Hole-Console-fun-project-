'use strict';

const { readFileSync } = require('node:fs');
const { DURATION, definitions, makeTexture } = require('./film.cjs');

const TAU = 2 * Math.PI;
const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const fract = value => value - Math.floor(value);
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gaussian = value => Math.exp(-value * value);
const wrapAngle = a => a - TAU * Math.floor((a + Math.PI) / TAU);

const CODE_PALETTE = [
  [183,213,247],[133,172,219],[141,224,209],[255,184,110],[202,174,244],
];
const HOT = [
  [110,49,145],[179,56,120],[223,77,92],[250,119,60],
  [255,162,64],[255,201,108],[255,231,172],[255,248,224],
];
const ARM = [
  [64,220,233],[98,149,255],[247,102,211],[255,184,77],
];
const WHITE = [255,243,224];
const BLUE = [100,157,217];
const RAMP = '.,:;~-=+*ox#%@';
const FINE = '...,,:::;;;---==++**';

function makeRandom(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

function makeRamp(stops) {
  return Array.from({length:256}, (_,i)=>{
    const x=i/255*(stops.length-1);
    const j=Math.min(stops.length-2,Math.floor(x));
    return stops[j].map((channel,k)=>mix(channel,stops[j+1][k],x-j));
  });
}

const DISK_INKS = makeRamp(HOT);
const ARM_INKS = ARM.map(color=>makeRamp([color,color.map(v=>mix(v,246,.58)),[225,242,255]]));
const CODE_LINES = readFileSync(__filename,'utf8').split(/\r?\n/)
  .map(line=>line.trim().replace(/[^\x20-\x7e]/g,' '))
  .filter(line=>/^(?:const|let|function|return|if|for) /.test(line) && line.length>=24 && line.length<=110);

function makeSource(columns, rows) {
  const random=makeRandom(8812233);
  const particles=[];
  for (let row=0;row<rows;row++) {
    let text='';
    while(text.length<columns+30) {
      text+=CODE_LINES[Math.floor(random()*CODE_LINES.length)]+'  ';
    }
    const offset=Math.floor(random()*23);
    const speed=(3+random()*10)*(row%5===0 ? -1 : 1);
    const phase=random()*TAU;
    const opacity=.55+random()*.43;
    for(let x=0;x<columns;x++) {
      const char=text.charCodeAt(x+offset);
      if(char===32) continue;
      const seed=random(), density=random(), band=random();
      const kind=(char>=48 && char<=57) ? 3 : char<48 || (char>=58 && char<=64) ? 4 :
        row%7===0 ? 2 : seed>.73 ? 1 : 0;
      particles.push({
        char, ink:CODE_PALETTE[kind], x, row, speed, phase, opacity, seed,density,
        delay:random()*.91, phi:random()*TAU, over:random(),
        radius:1.10+2.31*Math.pow(band,1.27), photon:random()<.097,
        scatter:(random()+random()-1), arm:Math.floor(random()*4),
        spiralRadius:.24+.97*Math.pow(random(),.72), inclination:random(),
        latitude:2*random()-1, split:random(),
      });
    }
  }
  return particles;
}

function makeField(cols,rows) {
  const n=cols*rows;
  // A terminal cell is roughly twice as tall as it is wide.
  const scale=Math.min(cols*.5,rows);
  const cellWidth=1/scale, cellHeight=2/scale;
  const halfWidth=cols*cellWidth*.5, halfHeight=rows*cellHeight*.5;
  const red=new Float32Array(n), green=new Float32Array(n), blue=new Float32Array(n);
  const weights=new Float32Array(n), keys=new Uint8Array(n);
  const rgb=new Uint8Array(n*3), chars=new Uint8Array(n);
  const xs=Float64Array.from({length:cols},(_,i)=>(i+.5)*cellWidth-halfWidth);
  const ys=Float64Array.from({length:rows},(_,i)=>(i+.5)*cellHeight-halfHeight);

  function clear() {
    red.fill(0);
    green.fill(0);
    blue.fill(0);
    weights.fill(0);
    keys.fill(0);
  }

  function write(index,color,weight,char=0,keyWeight=weight) {
    red[index]+=color[0]*weight;
    green[index]+=color[1]*weight;
    blue[index]+=color[2]*weight;
    if(char && keyWeight>weights[index]) {
      weights[index]=keyWeight;
      keys[index]=char;
    }
  }

  function deposit(x,y,color,weight,char=0,single=false) {
    if(weight<.006) return;
    const ix=(x+halfWidth)/cellWidth-.5;
    const iy=(y+halfHeight)/cellHeight-.5;
    const column=Math.floor(ix), row=Math.floor(iy);
    const fx=ix-column, fy=iy-row;
    for(let dy=0;dy<2;dy++) {
      const ry=row+dy;
      if(ry<0 || ry>=rows) continue;
      for(let dx=0;dx<2;dx++) {
        const rx=column+dx;
        if(rx<0 || rx>=cols) continue;
        const mass=weight*(dx ? fx : 1-fx)*(dy ? fy : 1-fy);
        if(mass<=.005) continue;
        const index=ry*cols+rx;
        if(!single) {
          write(index,color,mass,char);
        } else if(dx===Number(fx>=.5) && dy===Number(fy>=.5)) {
          write(index,color,mass,char,Math.max(mass,weight*.48));
        } else {
          write(index,color,mass*.68);
        }
      }
    }
  }

  function finish(style, exposure=1) {
    const ramp=style==='fine' ? FINE : RAMP;
    for(let i=0;i<n;i++) {
      const peak=Math.max(red[i],green[i],blue[i]);
      if(peak<9.5) {
        chars[i]=32;
        continue;
      }
      const light=255*(1-Math.exp(-peak*exposure/128));
      const gain=light/peak;
      const k=i*3;
      rgb[k]=Math.min(255,Math.round(red[i]*gain));
      rgb[k+1]=Math.min(255,Math.round(green[i]*gain));
      rgb[k+2]=Math.min(255,Math.round(blue[i]*gain));
      const density=Math.min(ramp.length-1,Math.floor(Math.pow(light/255,.89)*ramp.length));
      const useSource=style!=='fine' && keys[i] && weights[i]>.135;
      chars[i]=useSource ? keys[i] : ramp.charCodeAt(density);
    }
    return {cols,rows,chars,rgb};
  }

  return {cols,rows,halfWidth,halfHeight,cellWidth,cellHeight,xs,ys,clear,write,deposit,finish};
}

function diskState(time, halfHeight) {
  const grow=smooth(2.29,9.1,time);
  const drain=smooth(12.87,14.9,time);
  const collapse=smooth(14.17,15.34,time);
  const scale=Math.min(.279,halfHeight*.52);
  const radius=scale*(.235+.765*grow)*(1+.085*drain)*(1-.92*collapse);
  const extent=scale*(.61+.39*grow)*(1-.88*collapse);
  const tilt=-.14+.14*Math.sin(time*.34);
  return {
    radius,extent,rearBend:.83*radius/extent,
    cy:.028*halfHeight+.021*Math.sin(time*.41),
    inclination:.315+.045*Math.sin(time*.48),
    cos:Math.cos(tilt), sin:Math.sin(tilt),
    strength:smooth(2.4,6.12,time)*(1-.985*drain),
    collar:smooth(2.09,3.67,time)*(1-smooth(14.84,15.38,time)),
    drain,collapse,
  };
}

function darkLanes(radius) {
  return (1-.84*gaussian((radius-1.73)/.088)) *
    (1-.97*gaussian((radius-2.35)/.154)) *
    (1-.91*gaussian((radius-2.94)/.121));
}

function diskHeat(radius, azimuth) {
  return clamp(1.045-(radius-1.14)*.425-.10*azimuth);
}

function rearHeight(radius,disk) {
  return radius*disk.inclination + disk.rearBend*(.82+.14*(radius-1.12));
}

function diskPoint(p, time, disk) {
  const angle=p.phi+time*(2.20/(p.radius**1.34))+disk.collapse*.70;
  const sinus=Math.sin(angle), cosine=Math.cos(angle);
  let x,y;
  if(p.photon) {
    const r=disk.radius*(1.005+.068*p.over);
    x=Math.cos(angle)*r;
    y=Math.sin(angle)*r;
  } else {
    const height=sinus<0 ? rearHeight(p.radius,disk) : p.radius*disk.inclination;
    x=cosine*disk.extent*p.radius;
    y=sinus*height*disk.extent;
    y+=disk.extent*(.019*Math.sin(p.radius*19+angle*4-time)+p.scatter*.040);
  }
  return {
    x:x*disk.cos-y*disk.sin, y:disk.cy+x*disk.sin+y*disk.cos,
    heat:p.photon ? .91+.09*p.seed : clamp(diskHeat(p.radius,cosine)+p.seed*.07),
    front:sinus>.29,
  };
}

function projectedRear(radius,x,disk) {
  return Math.sqrt(Math.max(0,1-(x/radius)**2))*rearHeight(radius,disk);
}

function diskEmission(field,index,radius,angle,t,strength) {
  const coverage=smooth(1.12,1.25,radius)*(1-smooth(3.21,3.58,radius));
  if(coverage<.012) return;
  const twist=angle*2.7-t*(1.8/radius**.52);
  const texture=.73+.27*Math.sin(19*radius+twist)*(.64+.36*Math.cos(3.4*angle+t*.58));
  const density=darkLanes(radius+.016*Math.sin(twist));
  const approach=1.14-.32*Math.cos(angle);
  const light=strength*coverage*density*texture*approach;
  if(light<.013) return;
  const heat=diskHeat(radius,Math.cos(angle));
  field.write(index,DISK_INKS[Math.round(heat*255)],light);
}

function drawDisk(field,disk,t) {
  const {radius,extent,cy,cos,sin,strength,inclination}=disk;
  if(disk.collar<.001 || radius<.012) return;
  const cell=field.cellWidth;
  for(let row=0;row<field.rows;row++) {
    const y=field.ys[row]-cy;
    if(Math.abs(y)>radius*1.13+extent*1.57) continue;
    for(let x=0;x<field.cols;x++) {
      const sx=field.xs[x];
      if(Math.abs(sx)>extent*3.85) continue;
      const u=(sx*cos+y*sin)/extent;
      const v=(-sx*sin+y*cos)/extent;
      const round=Math.hypot(sx,y)/radius;
      const i=row*field.cols+x;

      if(strength>.009 && v>-.032) {
        const rho=Math.hypot(u,v/inclination);
        const phi=Math.atan2(v/inclination,u);
        const occlusion=round<.993 ? .24*smooth(.73,.96,v*extent/radius) : 1;
        diskEmission(field,i,rho,phi,t,1.42*strength*occlusion);
      }

      if(strength>.009 && v<0 && round>1.011 && Math.abs(u)<3.61) {
        let low=Math.max(1.12,Math.abs(u)), high=3.61;
        const altitude=-v;
        const near=projectedRear(low,u,disk), far=projectedRear(high,u,disk);
        if(altitude>=near && altitude<=far) {
          for(let n=0;n<7;n++) {
            const middle=(low+high)*.5;
            if(projectedRear(middle,u,disk)<altitude) low=middle;
            else high=middle;
          }
          const r=(low+high)*.5;
          const phi=-Math.acos(Math.max(-1,Math.min(1,u/r)));
          const fade=smooth(0,.21,altitude);
          diskEmission(field,i,r,phi,t,1.15*strength*fade);
        }
      }

      const collar=gaussian((round-1.019)/(.024+cell*.50/radius));
      if(collar>.014) {
        const brightSide=.54+.58*smooth(.46,-.81,sx/radius);
        field.write(i,WHITE,disk.collar*collar*brightSide*1.35);
      }
      const halo=gaussian((round-1.087)/(.043+cell*.42/radius));
      if(halo>.05 && round>1.018) {
        field.write(i,DISK_INKS[181],disk.collar*halo*.24);
      }
    }
  }
}

function sourcePoint(p,field,time) {
  const flowing=Math.min(time,2.05+p.delay*.74);
  const col=(p.x+Math.round(p.speed*flowing)+field.cols*4)%field.cols;
  return {
    col,
    x:field.xs[col],
    y:field.ys[p.row]+Math.sin(p.phase+flowing*1.8)*.006,
  };
}

function spiralState(time,halfHeight) {
  const age=time-15.16;
  const turn=-.39+.25*Math.sin(age*.275);
  return {
    age,
    angle:age*.43-1.42,
    fit:Math.min(1.04,Math.max(.45,halfHeight/.63)),
    reveal:smooth(15.08,17.42,time),
    open:smooth(15.18,18.65,time),
    tip:.65+.16*Math.sin(age*.28),
    cos:Math.cos(turn),sin:Math.sin(turn),
    fade:1-smooth(27.1,30.34,time),
  };
}

function spiralPoint(p,state) {
  const radius=p.spiralRadius*(.16+.84*state.open)*state.fit;
  const theta=p.arm*TAU/4+state.angle+p.spiralRadius*4.5+p.scatter*(.36+.15*p.spiralRadius);
  const x=Math.cos(theta)*radius;
  const y=Math.sin(theta)*radius*state.tip;
  return {
    x:x*state.cos-y*state.sin,
    y:x*state.sin+y*state.cos+p.scatter*radius*.066,
  };
}

function drawSpiral(field,state,t) {
  if(state.reveal<.008 || state.fade<.009) return;
  const open=.16+.84*state.open;
  const scale=state.fit*open;
  const whitespace=smooth(15.3,17.0,t);
  for(let row=0;row<field.rows;row++) {
    const y=field.ys[row];
    for(let column=0;column<field.cols;column++) {
      const x=field.xs[column];
      const rx=(x*state.cos+y*state.sin)/scale, ry=(-x*state.sin+y*state.cos)/(scale*state.tip);
      const r=Math.hypot(rx,ry);
      const radial=smooth(.17,.32,r)*(1-smooth(.95,1.28,r));
      if(radial<.015) continue;
      const a=Math.atan2(ry,rx)-state.angle-4.5*r;
      const arm=Math.round(a/(TAU/4));
      const difference=wrapAngle(a-arm*TAU/4);
      const index=((arm%4)+4)%4;
      const band=gaussian(difference/(.105+.149*r));
      const next=gaussian((difference-.18)/(.24+r*.15));
      const cut=.58+.42*Math.sin(22*r+a*2.4-state.age*.8)**2;
      const value=radial*state.reveal*state.fade*whitespace*cut*(.72*band+.10*next);
      if(value>.012) field.write(row*field.cols+column,ARM_INKS[index][Math.round(21+112*band)],value);
    }
  }
  const ring=.042+.043*smooth(20.3,26.7,t);
  for(let i=0;i<150;i++) {
    const a=i*TAU/150+state.age*.53;
    const mass=(.18+.15*Math.sin(i*.192-t*4)**2)*state.reveal*state.fade;
    field.deposit(Math.cos(a)*ring,Math.sin(a)*ring,WHITE,mass);
  }
}

function planetStates(time,field) {
  const {halfWidth,halfHeight}=field;
  const wide=smooth(1.04,1.64,halfWidth);
  return definitions.map((planet,i)=>{
    const land=smooth(28.5+i*.78,35.2+i*.48,time);
    const solid=smooth(planet.start+.71,planet.start+3.81,time);
    const x=mix([-.37,.26,-.42][i],[-.59,.025,.60][i]*halfWidth,wide);
    const y=mix([-.475,.026,.490][i]*halfHeight,[-.23,.22,-.15][i],wide);
    const radius=[.278,.318,.222][i]*(.73+.27*land);
    const tip=planet.tilt;
    return {
      ...planet,solid,
      x:x*(.67+.33*land)+.013*Math.sin(time*.47+i),
      y:y*(.63+.37*land)+.018*Math.sin(time*.57+i*1.08),
      radius, cos:Math.cos(tip), sin:Math.sin(tip),
      spin:(time-29)*planet.speed/TAU+[.345,.262,.310][i],
    };
  });
}

function accretingWorld(p, world, time) {
  const settle=smooth(world.start+p.delay,world.start+3.82+p.delay,time);
  const contraction=(1-settle)**1.71;
  const angle=p.phi+time*(1.60+.35*p.over)+settle*3.72;
  const shell=Math.sqrt(1-p.latitude*p.latitude);
  const r=(.39+.37*p.spiralRadius)*contraction+world.radius*(.26+settle*.75)*shell;
  const x=Math.cos(angle)*r;
  const y=Math.sin(angle)*r*mix(.64,1,settle)+p.scatter*.075*contraction;
  const depth=smooth(-.21,.22,Math.sin(angle));
  return {
    x:world.x+x*world.cos-y*world.sin,
    y:world.y+x*world.sin+y*world.cos,
    visibility:mix(1,mix(.38,1,depth),smooth(.31,.63,settle))*(1-smooth(.49,1,settle)),
  };
}

function drawPlanets(field, worlds, textures, time) {
  const ringTilt=-.31+.033*Math.sin(time*.38);
  const ringX=Math.cos(ringTilt), ringY=Math.sin(ringTilt);
  const beltTip=.27+.032*Math.sin(time*.44);
  for(let i=0;i<worlds.length;i++) {
    const p=worlds[i];
    if(p.solid<.014) continue;
    const tex=textures[i];
    const size=p.radius*(.45+.55*smooth(0,.88,p.solid));
    const cloudShift=(time-28)*.006;
    const ringOn=i===1 ? smooth(p.start+1.52,p.start+4.09,time) : 0;
    const lighting=smooth(0,.78,p.solid);
    const minR=Math.max(0,Math.floor((p.y-size*1.11+field.halfHeight)/field.cellHeight));
    const maxR=Math.min(field.rows-1,Math.ceil((p.y+size*1.12+field.halfHeight)/field.cellHeight));
    const reach=ringOn>0 ? 2.2 : 1.14;
    for(let row=minR;row<=maxR;row++) {
      const y=(field.ys[row]-p.y)/size;
      for(let c=0;c<field.cols;c++) {
        const x=(field.xs[c]-p.x)/size;
        if(Math.abs(x)>reach) continue;
        const r=Math.hypot(x,y);
        const idx=row*field.cols+c;
        if(r<1) {
          const z=Math.sqrt(1-r*r);
          const rx=x*p.cos+y*p.sin;
          const ry=-x*p.sin+y*p.cos;
          const u=Math.atan2(z,rx)/TAU+.5+p.spin;
          const lat=Math.min(tex.h-1,Math.floor((Math.asin(Math.max(-1,Math.min(1,ry)))/Math.PI+.5)*tex.h));
          const offset=(lat*tex.w+Math.floor(fract(u)*tex.w))*4;
          const clouds=(lat*tex.w+Math.floor(fract(u+(i===0?cloudShift:0))*tex.w))*4+3;
          const vapor=tex.data[clouds]/255;
          const diffuse=-.53*x-.64*y+.55*z;
          let light=.205+.84*Math.max(0,diffuse)**.74;
          if(i===1) {
            const normal=.292*x+.910*y-.29*z;
            const dist=normal/.896;
            if(dist>0) {
              const cast=Math.hypot(x-.53*dist,y-.64*dist,z+.55*dist);
              light*=1-ringOn*.60*smooth(1.19,1.38,cast)*(1-smooth(1.94,2.12,cast));
            }
          }
          const liquid=i===0 ? Math.max(0,-.29*x-.38*y+.88*z)**39*(1-vapor)*.46 : 0;
          const edge=(1-z)**2.7*(.058+smooth(-.31,.65,diffuse)*(i===0?.64:.26));
          const color=[
            mix(tex.data[offset],235,vapor)*light+liquid*136+edge*p.rgb[0],
            mix(tex.data[offset+1],i===0?239:214,vapor)*light+liquid*190+edge*p.rgb[1],
            mix(tex.data[offset+2],i===0?252:180,vapor)*light+liquid*218+edge*p.rgb[2],
          ];
          field.write(idx,color,lighting*1.49);
        } else if(r<1.10) {
          const lit=smooth(-.34,.50,-.61*x-.64*y);
          const rim=gaussian((r-1.005)/.041)*lit*lighting*(i===0?.70:.28);
          field.write(idx,p.rgb,rim);
        }

        if(ringOn>.012) {
          const ringU=x*ringX+y*ringY;
          const ringV=-x*ringY+y*ringX;
          const band=Math.hypot(ringU,ringV/beltTip);
          if((r>=1 || ringV>0) && band>=1.17 && band<=2.14) {
            const division=1-.94*gaussian((band-1.76)/.044);
            const spread=smooth(1.17,1.24,band)*(1-smooth(2.07,2.14,band));
            const stripes=.53+.47*Math.sin(band*83+Math.atan2(ringV,ringU)*1.54)**2;
            const angle=.81-.26*Math.tanh(ringU*2.9);
            const brightness=ringOn*lighting*stripes*division*spread*angle*.98;
            field.write(idx,[235,194,140],brightness);
          }
        }
      }
    }
  }
}

function drawStars(field, time, stars) {
  const count=Math.min(stars.length,Math.round(238*Math.sqrt(field.halfWidth*field.halfHeight)));
  for(let i=0;i<count;i++) {
    const star=stars[i];
    const x=field.halfWidth*(fract(star.x+star.speed*time)*2-1);
    const y=field.halfHeight*(star.y-.5)*2;
    const blink=.26+.73*Math.sin(star.phase+time*star.frequency)**2;
    const weight=star.light*blink;
    field.deposit(x,y,BLUE,weight,star.char);
  }
}

function moveSymbols(field,particles,t,disk,spiral,worlds) {
  const flight=smooth(15.08,17.35,t);
  const condense=smooth(27.12,29.36,t);
  const fade=1-smooth(35.0,38.3,t);
  const warmth=smooth(3.15,6.37,t);
  const laggedTime=t-.065;
  const laggedWorlds=condense>.01 ? planetStates(laggedTime,field) : null;
  const laggedSpiral=laggedWorlds ? spiralState(laggedTime,field.halfHeight) : null;
  for(const p of particles) {
    const visible=smooth(.14+p.delay*.86,.78+p.delay*.63,t);
    const outer=p.seed>.874 ? 1.8+2.6*p.over : 0;
    const draw=smooth(1.82+p.delay*1.76+outer*.26,6.04+p.delay*1.32+outer,t);
    const lit=visible*p.opacity*(.76+.24*Math.sin(p.phase+t*2.12)**2);
    if(draw<.0005) {
      const start=sourcePoint(p,field,t);
      if(t<=2.20 || Math.hypot(start.x,start.y-disk.cy)>=disk.radius*.963) {
        field.write(p.row*field.cols+start.col,p.ink,lit,p.char);
      }
      continue;
    }
    const orbit=diskPoint(p,t,disk);
    const heat=DISK_INKS[Math.round(orbit.heat*255)];
    let color=p.ink;
    let weight=lit;
    let x,y;
    if(draw<.999) {
      const start=sourcePoint(p,field,t);
      const x0=start.x, y0=start.y-disk.cy;
      const radial=Math.hypot(x0,y0);
      const twist=draw*(2.90-.36*radial+.72*p.over);
      const shrink=1-.62*smooth(.05,.93,draw);
      const u=(x0*Math.cos(twist)-y0*Math.sin(twist))*shrink;
      const v=(x0*Math.sin(twist)+y0*Math.cos(twist))*shrink+disk.cy;
      const settle=smooth(.19,1,draw);
      x=mix(u,orbit.x,settle);
      y=mix(v,orbit.y,settle);
      const tint=warmth*smooth(.06,.84,draw);
      color=[mix(p.ink[0],heat[0],tint),mix(p.ink[1],heat[1],tint),mix(p.ink[2],heat[2],tint)];
      weight=lit*mix(1,.29+.39*p.density,draw);
    } else {
      x=orbit.x;
      y=orbit.y;
      color=heat;
      const inBand=p.photon ? 1.33 : .13+.87*darkLanes(p.radius);
      const remaining=p.photon ? 1-.90*disk.collapse : 1-.97*disk.drain;
      weight=(.13+.45*p.density)*inBand*remaining*(.76+.24*Math.sin(p.phase+t*3)**2);
    }

    if(flight>.001) {
      const target=spiralPoint(p,spiral);
      x=mix(x,target.x,flight);
      y=mix(y,target.y,flight);
      color=ARM_INKS[p.arm][Math.round(208*p.density)];
      weight=mix(weight,(.18+.69*p.density)*spiral.reveal,flight);
    }

    if(condense>.001) {
      const id=p.arm===3 ? Math.floor(p.split*3) : p.arm;
      const planet=worlds[id];
      const begin=27.35+p.delay;
      const end=30.4+(planet.start-29)*.69+p.delay;
      const turn=smooth(begin,end,t);
      const target=accretingWorld(p,planet,t);
      x=mix(x,target.x,turn);
      y=mix(y,target.y,turn);
      color=[
        mix(color[0],planet.rgb[0],turn),
        mix(color[1],planet.rgb[1],turn),
        mix(color[2],planet.rgb[2],turn),
      ];
      weight*=mix(1,target.visibility,turn)*fade;
      if(laggedWorlds && p.seed>.84 && weight>.17 && turn>.18) {
        const previous=accretingWorld(p,laggedWorlds[id],laggedTime);
        const start=spiralPoint(p,laggedSpiral);
        const progress=smooth(begin,end,laggedTime);
        const px=mix(start.x,previous.x,progress), py=mix(start.y,previous.y,progress);
        const distance=Math.hypot(x-px,y-py);
        if(distance>field.cellWidth*.65 && distance<.21) {
          field.deposit(px,py,color,weight*.29,46,true);
        }
      }
    }

    const distance=Math.hypot(x,y-disk.cy);
    if(flight<.32 && t>2.2 && distance<disk.radius*.982) {
      const foreground=((y-disk.cy)*disk.cos-x*disk.sin)/disk.radius;
      if(!orbit.front || draw<.95 || foreground<.79) continue;
      weight*=.28;
    }
    field.deposit(x,y,color,weight,p.char,true);
  }
}

function createGlyphFilm() {
  let field;
  let particles;
  let textures;
  const random=makeRandom(921120);
  const stars=Array.from({length:720},()=>({
    x:random(), y:random(), speed:.0007+random()*.004,
    frequency:.42+random()*1.2, phase:random()*TAU, light:.045+random()**3*.27,
    char:'.+:;'.charCodeAt(Math.floor(random()*4)),
  }));

  function prepare() {
    if(!textures) textures=definitions.map((_,i)=>makeTexture(i));
  }

  function draw(elapsed,cols,rows,style) {
    if(!field || field.cols!==cols || field.rows!==rows) {
      field=makeField(cols,rows);
      particles=makeSource(cols,rows);
    }
    const t=Math.max(0,Math.min(DURATION,elapsed));
    const disk=diskState(t,field.halfHeight);
    const spiral=spiralState(t,field.halfHeight);
    const worlds=planetStates(t,field);
    field.clear();
    drawStars(field,elapsed,stars);
    drawDisk(field,disk,t);
    drawSpiral(field,spiral,t);
    if(t>28.4) {
      prepare();
      drawPlanets(field,planetStates(elapsed,field),textures,elapsed);
    }
    if(t<38.3) moveSymbols(field,particles,t,disk,spiral,worlds);
    const flash=gaussian((t-15.24)/.095);
    for(let i=0;i<24 && flash>.02;i++) {
      const a=i*TAU/24;
      const r=.02+(i%7)*.012;
      field.deposit(Math.cos(a)*r,Math.sin(a)*r,[218,234,255],flash*1.03,'*+X#'.charCodeAt(i%4));
    }
    return field.finish(style);
  }

  draw.prepare=prepare;
  return draw;
}

module.exports={createGlyphFilm,makeField};
