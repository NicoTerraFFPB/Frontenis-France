/* Les trois fautes montrées après le point : [instant, x, hauteur, z, nature], même repère que point.js */
const G=9.81;
export const FAUTES=[
 {de:13.36,a:14.81,k:0,c:[[13.36,2.2,1.0,15.5,'frappe'],[13.88,3.9,.33,.03,'frontis'],[14.06,4.2,.03,1.5,'rebond'],[14.50,4.9,.03,3.9,'fin'],[14.81,5.4,.03,5.5,'fin']]},
 {de:15.36,a:16.86,k:1,c:[[15.36,7.4,1.0,15.5,'frappe'],[16.06,5.6,10.75,.03,'frontis'],[16.86,5.2,7.2,3.4,'fin']]},
 {de:17.46,a:19.11,k:2,c:[[17.46,2.6,1.0,14.5,'frappe'],[17.98,6.6,4.2,.03,'frontis'],[18.62,11.3,.03,7.6,'rebond'],[19.11,13.2,1.75,10.6,'fin']]}];
export const faute=t=>FAUTES.find(f=>t>=f.de&&t<=f.a);
export function vol(f,t){const c=f.c;let i=0;while(i<c.length-2&&c[i+1][0]<=t)i++;const a=c[i],b=c[i+1],d=b[0]-a[0],s=t-a[0],u=s/d;return[a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u+.5*G*s*(d-s),a[3]+(b[3]-a[3])*u]}
