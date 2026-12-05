/** Rendering only. Always reach the newest authoritative target by the deadline. */
export function advanceVisualProgress(current:number,target:number,dtSeconds:number,targetAgeMs:number):number {
  if(targetAgeMs>=120 || Math.abs(target-current)<0.0001)return target;
  return current+(target-current)*(1-Math.exp(-28*Math.min(.1,Math.max(0,dtSeconds))));
}
