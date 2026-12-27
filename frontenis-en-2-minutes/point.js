import {faute,vol} from './fautes.js';
/* Le point : instants (secondes), position de la pelote en mètres [x, hauteur, z], nature du contact */
export const CONTACTS=[[-0.8, 8.93, 0.98, 18.08, "main", "b1"], [-0.52, 9.2, 0.03, 17.99, "sol", ""], [0, 9.4, 0.92, 17.85, "service", "b1"], [0.56, 3.03, 4.5, 0.03, "frontis", ""], [0.93, 0.03, 4.1, 7.6, "mur", ""], [1.46, 1.9, 0.03, 14.5, "rebond", ""], [2.5, 4.6, 0.95, 22.3, "frappe", "r2"], [3.25, 3.3, 5.9, 0.03, "frontis", ""], [4.3, 2.7, 0.03, 20.5, "rebond", ""], [5.15, 3.05, 2.9, 29.94, "fond", ""], [5.8, 3.45, 0.95, 25.8, "frappe", "b2"], [6.7, 6.1, 4.4, 0.03, "frontis", ""], [7.26, 7.2, 1.45, 11.4, "volee", "r1"], [7.63, 5.0, 2.4, 0.03, "frontis", ""], [8.08, 4.0, 0.03, 7.4, "rebond", ""], [8.88, 2.95, 0.88, 12.5, "frappe", "b1"], [9.18, 0.03, 1.3, 5.4, "mur", ""], [9.43, 2.3, 1.1, 0.03, "frontis", ""], [9.59, 4.5, 0.03, 1.3, "rebond", ""], [10.34, 14.52, 1.88, 4.6, "filet", ""], [10.94, 13.7, 0.03, 5.3, "sol", ""], [11.36, 13.0, 0.03, 5.9, "sol", ""], [11.71, 12.6, 0.03, 6.2, "sol", ""], [12.86, 12.1, 0.03, 6.6, "sol", ""]];
export const T_BALLE=CONTACTS[0][0];
const G=9.81,N=CONTACTS.length;
/* vol libre entre deux contacts */
export function pelote(T){
  if(T<=T_BALLE)return CONTACTS[0].slice(1,4);
  const fa=faute(T);if(fa)return vol(fa,T);
  if(T>=CONTACTS[N-2][0]){const u=Math.min((T-CONTACTS[N-2][0])/1.15,1),k=1-(1-u)**2,a=CONTACTS[N-2],b=CONTACTS[N-1];return [1,2,3].map(i=>a[i]+(b[i]-a[i])*k)}
  let i=0;while(i<N-2&&CONTACTS[i+1][0]<=T)i++;
  const a=CONTACTS[i],b=CONTACTS[i+1],d=b[0]-a[0],t=T-a[0],u=t/d;
  return [a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u+.5*G*t*(d-t),a[3]+(b[3]-a[3])*u];
}
