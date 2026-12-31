from base import *;from multiprocessing import Pool;import pickle
if __name__=='__main__':
    with Pool(4) as P:
        for s in('dev','test'):
            r=P.map(e_wav,sorted(glob.glob(f'neg/{s}/*.wav')),8);pickle.dump(([v.astype(np.float16) for v,_ in r],sum(h for _,h in r)/3600),open(f'neg_{s}.pkl','wb'));print(s,len(r),sum(h for _,h in r)/3600,flush=True)
