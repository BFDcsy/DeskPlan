'use strict';
// Electron's work areas and window bounds use device-independent pixels.
const SNAP=32;
function nearest(start,end){
  if(Math.min(start,end)>SNAP)return 0;
  return start<=end?-1:1;
}
function detect(bounds,area){
  const dx=bounds.x-area.x,dy=bounds.y-area.y;
  return {
    horizontal:nearest(dx,area.width-bounds.width-dx),
    vertical:nearest(dy,area.height-bounds.height-dy)
  };
}
function position(start,space,size,value,edge){
  const end=start+space-size;
  if(edge===1)return end;
  if(edge===-1)return start;
  return Math.max(start,Math.min(end,value));
}
function place(bounds,area,dock){
  const width=Math.min(area.width,Math.max(300,Math.round(bounds.width)));
  const height=Math.min(area.height,Math.max(240,Math.round(bounds.height)));
  return {
    x:position(area.x,area.width,width,bounds.x,dock.horizontal),
    y:position(area.y,area.height,height,bounds.y,dock.vertical),
    width,height
  };
}
module.exports={detect,place};
