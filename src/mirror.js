import * as T from 'three'
import {laneCenter} from './freeway.js'

// Reuse the current world and vehicle transforms. The small rear feed uses the
// same simulation tick as the main camera, including a lateral move in progress.
export function rearMirror(renderer,scene,display){
  const camera=new T.PerspectiveCamera(17,2.55,.2,260)
  const target=new T.WebGLRenderTarget(510,200)
  target.texture.colorSpace=T.SRGBColorSpace
  target.texture.repeat.x=-1
  target.texture.offset.x=1
  const overlay=new T.Scene()
  const screen=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const material=new T.MeshBasicMaterial({map:target.texture,depthWrite:false,depthTest:false})
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material)
  quad.position.z=-1
  overlay.add(quad)
  return {
    aim(d,follower){
      if(display.clientWidth===0||(!follower&&(!d.flow||!d.check)))return
      const eye=d.track.at(d.distance-2.6,d.offset)
      camera.position.set(eye.x,2.2,eye.z)
      if(follower){
        const {car,gap}=follower
        camera.fov=14+21*(1-T.MathUtils.smoothstep(gap,3,21))
        camera.updateProjectionMatrix()
        camera.lookAt(car.x,.88,car.z)
        camera.updateMatrixWorld()
        return camera
      }
      // Use the closest gap on either side of the axle to keep the view
      // continuous as a car goes from approaching to alongside to ahead.
      const gap=Math.min(d.check.front,d.check.rear)
      const near=1-T.MathUtils.smoothstep(gap,0,25)
      const depth=1/((1-near)/40.4+near/4.4)
      const focus=d.track.at(d.distance-2.6-depth,laneCenter(d.check.target))
      camera.fov=17+22*near
      camera.updateProjectionMatrix()
      camera.lookAt(focus.x,.65*near,focus.z)
      camera.updateMatrixWorld()
      return camera
    },
    draw(){
      const r=display.getBoundingClientRect()
      renderer.shadowMap.autoUpdate=false
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
      renderer.shadowMap.autoUpdate=true
      renderer.autoClear=false
      renderer.setViewport(r.x,innerHeight-r.bottom,r.width,r.height)
      renderer.render(overlay,screen)
      renderer.setViewport(0,0,innerWidth,innerHeight)
      renderer.autoClear=true
    }
  }
}
