import * as T from "three";

// The framebuffer already contains display-encoded colour. Compose after
// Three's output transform. Depth testing stays on the actual wake geometry.
export const refraction=`
uniform sampler2D backdrop;
uniform vec2 pixels;
uniform float bend;
vec4 refractScene(vec4 ink,vec2 displacement,float mask){
  float opacity=clamp(mask*bend,0.,1.);
  if(opacity<.001)return ink;
  // Air bends the short waves a little more than the long ones.
  vec2 shift=displacement*(pixels.y/720.);
  vec3 background=vec3(
    texture2D(backdrop,clamp((gl_FragCoord.xy+shift*.86)/pixels,vec2(.001),vec2(.999))).r,
    texture2D(backdrop,clamp((gl_FragCoord.xy+shift)/pixels,vec2(.001),vec2(.999))).g,
    texture2D(backdrop,clamp((gl_FragCoord.xy+shift*1.14)/pixels,vec2(.001),vec2(.999))).b);
  float a=ink.a+opacity*(1.-ink.a);
  return vec4((ink.rgb*ink.a+background*opacity*(1.-ink.a))/max(.001,a),a);
}`;
export const airUniforms=()=>({backdrop:{value:null as T.Texture|null},pixels:{value:new T.Vector2(1,1)},bend:{value:0}});

/** Each kind of wave: its life (ms), radius (m), shader profile and how far
 * it bends what is behind it (px at 720 lines). A front faces the camera (a
 * shell of pressed air), the others lie across their axis. */
export const WAVES={
  release:{ms:182,size:.43,kind:0,bend:5},
  head:{ms:94,size:.29,kind:1,bend:11},
  ground:{ms:290,size:.85,kind:0,bend:5},
  stone:{ms:520,size:.85,kind:3,bend:5},
  front:{ms:300,size:1,kind:4,bend:15},
} as const;

/** Lazily copy once on the first visible wake. No second scene render,
 * readback, processing of the HUD, or copy while no wake is visible. */
export class AirWake {
  private frame=-1;
  private detail=true;
  private readonly axis=new T.Vector3();
  private readonly forward=new T.Vector3(0,0,1);
  private readonly backdrop={value:null as T.Texture|null};
  get textureBytes(){return this.texture?this.size.x*this.size.y*4:0;}
  copied(frame:number){return this.frame===frame;}
  private release(){
    this.texture?.dispose();this.texture=undefined;
    this.backdrop.value=null;this.frame=-1;
  }
  setDetail(enabled:boolean){
    if(this.detail===enabled)return;
    this.detail=enabled;
    if(!enabled)this.release();
  }
  private readonly size=new T.Vector2();
  private texture?:T.FramebufferTexture;
  private readonly waves:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>[]=[];
  private cursor=0;
  constructor(scene:T.Scene,readonly reduced=false){
    for(let i=0;i<8;i++){
      const mat=new T.ShaderMaterial({
        transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
        uniforms:{...airUniforms(),age:{value:0},kind:{value:0},push:{value:5}},
        vertexShader:`varying vec2 v;uniform float kind;
          void main(){
            v=uv*2.-1.;
            vec4 p=modelViewMatrix*vec4(position,1.);
            if(kind==1.||kind==4.){
              p=modelViewMatrix*vec4(0.,0.,0.,1.);
              p.xy+=position.xy*length(modelViewMatrix[0].xyz);
            }
            gl_Position=projectionMatrix*p;
          }`,
        fragmentShader:refraction+`
          uniform float age,kind,push;varying vec2 v;
          void main(){
            float r=length(v);
            if(kind==4.){
              // A thin shell racing out and slowing: what is behind it is
              // drawn outward at its front, inward behind.
              float at=.12+.8*(1.-pow(1.-age,2.4)),wide=.055+.13*age,q=(r-at)/wide;
              float shell=exp(-q*q),gone=pow(1.-age,1.35)*(1.-smoothstep(.9,1.,r));
              float rim=exp(-q*q*9.)*gone;
              gl_FragColor=refractScene(vec4(vec3(1.,.97,.92),rim*.14),
                v/max(.02,r)*(-q*1.65*shell)*push*gone,shell*step(.02,gone));
              return;
            }
            float d=r-(.19+.76*sqrt(age));
            float crest=exp(-abs(d)*36.);
            float field=exp(-abs(d)*10.);
            if(kind==1.)field=1.-smoothstep(.08,1.,r);
            float life=(1.-age)*(1.-smoothstep(.87,1.,r));
            vec2 n=v/max(.02,r);
            float shine=kind==1.?.09:.2;
            // A brief branching surface accent on hard stone only.
            float fracture=0.;
            if(kind==3.){
              float angle=atan(v.y,v.x);
              float seam=abs(sin(5.*angle+.14*sin(62.*r)+.28*sin(angle*9.+r*24.)))*r;
              fracture=(1.-smoothstep(.002,.014+fwidth(seam),seam))*
                (1.-smoothstep(.22,.54+.17*cos(7.*angle),r))*life;
            }
            gl_FragColor=refractScene(vec4(mix(vec3(.92,.94,1.),vec3(.18,.135,.09),step(.01,fracture)),
              max(crest*shine*life,fracture)) ,
              n*push*(kind==1.?r:sign(d))*field*life,field*life);
          }`
      });
      const wave=new T.Mesh(new T.PlaneGeometry(2,2),mat);
      wave.visible=false;wave.name="Pressure front";this.attach(wave);
      scene.add(wave);this.waves.push(wave);
    }
  }
  attach(mesh:T.Mesh){
    mesh.renderOrder=-2;
    (mesh.material as T.ShaderMaterial).uniforms.backdrop=this.backdrop;
    mesh.onBeforeRender=(renderer,_scene,_camera,_geometry,material)=>{
      const u=(material as T.ShaderMaterial).uniforms;
      u.bend!.value=0;
      if(!this.detail||this.reduced||renderer.getRenderTarget())return;
      if(this.frame!==renderer.info.render.frame){
        renderer.getDrawingBufferSize(this.size);
        const {x,y}=this.size;
        if(!x||!y||Math.max(x,y)>renderer.capabilities.maxTextureSize){
          this.release();
          return;
        }
        if(this.texture?.image.width!==x||this.texture.image.height!==y){
          this.release();
          this.texture=new T.FramebufferTexture(x,y);
          this.texture.minFilter=this.texture.magFilter=T.LinearFilter;
        }
        renderer.copyFramebufferToTexture(this.texture);
        this.frame=renderer.info.render.frame;
      }
      u.backdrop!.value=this.texture;
      u.pixels!.value=this.size;
      u.bend!.value=1;
    };
  }
  /** `scale`: its size and force against the kind's own. */
  pulse(at:T.Vector3,axis:T.Vector3,now:number,kind:keyof typeof WAVES,scale=1){
    if(this.reduced)return;
    const w=WAVES[kind],mesh=this.waves[this.cursor++%this.waves.length]!;
    mesh.position.copy(at);
    mesh.quaternion.setFromUnitVectors(this.forward,this.axis.copy(axis).normalize());
    mesh.userData={now,life:w.ms*Math.sqrt(scale)};
    mesh.material.uniforms.kind!.value=w.kind;
    mesh.material.uniforms.push!.value=w.bend*Math.min(1.4,.5+.5*scale);
    mesh.scale.setScalar(w.size*scale);
  }
  update(now:number){
    for(const mesh of this.waves){
      const t=(now-mesh.userData.now)/mesh.userData.life;
      mesh.visible=t>=0&&t<1;
      if(mesh.visible)mesh.material.uniforms.age!.value=t;
    }
  }
  clear(){this.release();for(const mesh of this.waves){mesh.visible=false;mesh.userData={};}}
  dispose(){
    this.release();
    for(const m of this.waves){m.removeFromParent();m.geometry.dispose();m.material.dispose();}
  }
}
