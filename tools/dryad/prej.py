import numpy as np
from hubs import *;from smooth import lap
z=np.load('body1.npz');BV=z['V'].astype(float);BQ=z['Q']
dm=np.min([np.linalg.norm(BV-b,axis=1) for a,b,_ in HUB],axis=0);near=np.where(dm<.24)[0];mp=-np.ones(len(BV),int);mp[near]=np.arange(len(near));fq=mp[BQ[(mp[BQ]>=0).all(1)]];BV[near]=lap(BV[near],fq,70,.5,np.clip((.20-dm[near])/.06,0,1))
np.savez('bodyj.npz',V=BV.astype(np.float32),Q=BQ)
