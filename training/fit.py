"""Fit an observation-to-control imitation policy on synthetic demonstrations only."""
from pathlib import Path
import json
import numpy as np

rng = np.random.default_rng(631)
def sample(n):
    speed = rng.uniform(0,34,n)
    target = rng.choice([7.5,16.5,19.5,27.78,12,14,24,9],n)
    lead = rng.choice([0,1],n)
    gap = np.where(lead, rng.uniform(2,55,n),55)
    relative = np.where(lead, rng.uniform(-15,10,n),0)
    stop = np.where((lead==1)|(target>14)|(rng.random(n)<.45),50,rng.uniform(0,48,n))
    hazard = (rng.random(n)<.09) & (stop<24)
    stop = np.where(hazard,0,stop)
    # Demonstrator competes between free driving, car following and stopping.
    cruise = (target-speed)*1.18
    follow = .37*(gap-3-1.22*speed)+1.25*relative
    brake = 1.45*(np.minimum(stop*1.15,np.sqrt(4.45*stop))-speed)
    brake = np.where(stop>=49,cruise,brake)
    longitudinal = np.where(hazard,-7.6,np.clip(np.minimum(np.minimum(cruise,follow),brake),-4,2.35))
    lateral = rng.uniform(-4.5,4.5,n)
    heading = rng.uniform(-.38,.38,n)
    curvature = rng.uniform(-.081,.033,n)
    steering = np.arctan(3.0*curvature)-.042*lateral-.715*heading
    x=np.stack([speed/20,target/20,gap/55,relative/10,stop/50,hazard,
                lateral/4,heading/.4,curvature/.08],axis=1)
    y=np.stack([longitudinal/6,steering/.48],axis=1)
    return x.astype('f'), y.astype('f')

def infer(x):
    a=np.maximum(x@w1+b1,0)
    b=np.maximum(a@w2+b2,0)
    return a,b,b@w3+b3

def weights(a,b):
    return [rng.normal(size=(a,b)).astype('f')*np.float32((2/a)**.5),np.zeros(b,'f')]
params=weights(9,40)+weights(40,32)+weights(32,2)
w1,b1,w2,b2,w3,b3=params
m=[np.zeros_like(p) for p in params]
v=[np.zeros_like(p) for p in params]
test_x,test_y=sample(12000)
for step in range(1,15001):
    x,y=sample(512)
    a,b,pred=infer(x)
    d=(pred-y)/len(x)
    db=(d@w3.T)*(b>0)
    da=(db@w2.T)*(a>0)
    grads=[x.T@da,da.sum(0),a.T@db,db.sum(0),b.T@d,d.sum(0)]
    lr=.002 if step<=10000 else .00035
    for i,(p,g) in enumerate(zip(params,grads)):
        m[i]=.9*m[i]+.1*g
        v[i]=.999*v[i]+.001*g*g
        p-=lr*m[i]/(1-.9**step)/(np.sqrt(v[i]/(1-.999**step))+1e-8)
    if step in (1000,3000,6000,9000,12000,15000):
        mae=np.abs(infer(test_x)[2]-test_y).mean(0)*[6,.48]
        print(step,'MAE (m/s^2, rad)',mae)
model=[{'weights':w.T.astype(float).round(8).tolist(),'bias':b.astype(float).round(8).tolist()}
       for w,b in [(w1,b1),(w2,b2),(w3,b3)]]
(Path(__file__).resolve().parents[1]/'src/policy.json').write_text(json.dumps(model,separators=(',',':')))
