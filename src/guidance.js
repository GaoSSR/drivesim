import * as T from 'three'
import {profile} from './freeway.js'
import {launchPath,clamp} from './motion.js'

// Share the steering reference with the cockpit's live route display.
export function plannedOffset(driver,ahead){
  const {distance,t,offset,intent,v}=driver
  const move=driver.detour??driver.move
  if(move?.startS!=null)return launchPath(move,distance+ahead).x
  if(move)return profile(move,t+Math.max(0,ahead)/Math.max(1,v)).x
  const u=clamp(ahead/Math.max(10,v*2.6),0,1)
  return offset+(intent-offset)*u*u*(3-2*u)
}

function overlay(geometry,fragment,order) {
  const material=new T.ShaderMaterial({
    uniforms:{time:{value:0},warning:{value:0},stop:{value:60}},transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv; uniform float time,warning,stop;
      void main(){
      ${fragment}
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.renderOrder=order
  mesh.frustumCulled=false
  return mesh
}

export function guidance(scene){
  const segments=128
  const road=new T.PlaneGeometry(1,1,1,segments).rotateX(-Math.PI/2)
  const path=overlay(road,`
    float d=vUv.y*64.-8.;
    float w=abs(vUv.x*2.-1.);
    float beam=1.-smoothstep(.15,.195,w);
    float edge=exp(-abs(w-.853)*68.);
    float halo=exp(-w*3.8);
    float glow=(1.-smoothstep(.64,.94,w))*.17+edge*.52+halo*.37;
    float signal=1.-smoothstep(.0,.07,abs(fract((d-time*3.2)/11.)-.48+w*.092));
    float arrow=signal*(1.-smoothstep(.21,.24,w))*smoothstep(3.,4.,d);
    vec3 color=mix(vec3(.13,.77,1.),vec3(.05,.57,1.),beam);
    color+=vec3(.14,.16,.05)*halo+arrow*.84;
    float alpha=glow+.64*beam+.6*arrow;
    alpha*=smoothstep(-8.,1.,d)*(1.-.92*(1.-smoothstep(1.8,3.4,abs(d)))*(1.-smoothstep(.42,.8,w)))*(1.-smoothstep(22.,55.,d));
    float rest=smoothstep(stop-1.,stop+1.,d);
    gl_FragColor=vec4(color,min(.97,alpha)*(1.-rest*.79));`,2)
  const radar=overlay(new T.PlaneGeometry(14,15).rotateX(-Math.PI/2),`
    vec2 p=vUv*2.-1.;
    float r=length(p);
    float a=abs(p.y)/max(.001,r);
    float k=fract(time*.68);
    float band=exp(-abs(r-.66)*42.);
    float wave=exp(-abs(r-.32-k*.64)*24.)*(1.-k);
    float glow=exp(-abs(r-.599)*12.);
    float arc=smoothstep(.45,1.,a);
    float alpha=(.7*band+.38*glow)*(.22+.78*arc)+wave*.56+exp(-r*2.)*.27;
    gl_FragColor=vec4(mix(vec3(.17+.36*band,.64+.25*band,1.),vec3(1.,.25,.07),warning),alpha*(1.-smoothstep(.91,1.,r)));`,3)
  const caution=overlay(new T.PlaneGeometry(4.2,7.4).rotateX(-Math.PI/2),`
    vec2 d=abs(vUv-.5)*vec2(4.2,7.4)-vec2(1.02,2.29);
    float r=length(max(d,0.));
    float a=.47*exp(-r*3.)+.77*exp(-abs(r-.29)*28.);
    gl_FragColor=vec4(1.,.38,.038,a);`,4)
  scene.add(path,radar,caution)
  return {path,radar,update(driver){
    const {track,distance,t}=driver
    radar.material.uniforms.warning.value=Number(!!(driver.hazard||driver.caution))
    caution.visible=radar.visible&&!!driver.detected&&!!driver.caution
    if(caution.visible){
      const c=driver.detected
      caution.position.set(c.x,.044,c.z)
      caution.rotation.y=-c.h
    }
    const {position}=road.attributes
    for(let k=0;k<=segments;k++) {
      const d=56-k*64/segments
      const shift=plannedOffset(driver,d)
      for(let i=0;i<2;i++){
        const p=track.at(distance+d,shift+(i===0?-2.12:2.12))
        position.setXYZ(2*k+i,p.x,.039,p.z)
      }
    }
    position.needsUpdate=true
    const p=driver.pose
    radar.position.set(p.x,.041,p.z)
    radar.rotation.y=-p.h
    path.material.uniforms.stop.value=driver.hazard?3:driver.stop<40?driver.stop+3:60
    path.material.uniforms.time.value=driver.odometer*.095
    radar.material.uniforms.time.value=t
  }}
}
