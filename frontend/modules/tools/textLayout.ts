import type {Run} from './nativeText'
export type Space={right:number,lines:number,step:number}
export const overflow='There isn’t enough clear space at the original size. Shorten the text or choose a larger area. Your edit is still here.'

// Coordinates are percentages of the displayed page, including its rotation.
export function room(c:HTMLCanvasElement,r:Run,all:Run[]):Space{
  const W=c.width,H=c.height
  const x=Math.max(0,Math.floor(r.x*W/100)), y=Math.max(0,Math.floor(r.y*H/100))
  const end=Math.ceil((r.x+r.w)*W/100),h=Math.ceil(r.h*H/100)
  const step=Math.ceil(1.55*h)
  const margin=Math.max(3,Math.ceil(.15*h))
  let limit=W-margin
  for(const other of all){
    if(other===r||other.x<r.x+r.w-.05)continue
    if(other.y<r.y+r.h&&other.y+other.h>r.y)limit=Math.min(limit,Math.floor(other.x*W/100)-margin)
  }
  const ctx=c.getContext('2d')!
  const area=ctx.getImageData(0,y,W,Math.max(1,Math.min(H-y,step*6)))
  const d=area.data
  const bg=r.scan?.paper??[255,255,255]
  function ink(i:number){
    return Math.max(Math.abs(d[i]-bg[0]),Math.abs(d[i+1]-bg[1]),Math.abs(d[i+2]-bg[2]))>42
  }
  // PDF.js substitutes some standard fonts. Allow for a small ink overhang
  // at the last glyph, while still respecting neighboring object bounds.
  for(let j=end+Math.max(2,Math.ceil(h*.08));j<limit;j++){
    let hits=0
    for(let k=0;k<h;k++)if(ink(4*(k*W+j))&&++hits>=2){limit=j-margin;break}
  }
  limit=Math.max(end,limit)
  let lines=1
  for(;lines<5;lines++){
    const top=lines*step-margin, bottom=lines*step+h+margin
    if(bottom>=area.height)break
    let count=0
    for(let k=top;k<bottom&&count<3;k++)for(let j=x;j<limit;j++){
      if(ink(4*(k*W+j))&&++count>=3)break
    }
    if(count>=3)break
  }
  return {right:limit*100/W,lines,step:100*step/H}
}

export function wrap(value:string,space:Space,fits:(s:string)=>boolean){
  const text=value.trim()
  if(!text)return []
  if(text.length>3000)throw Error(overflow)
  if(fits(text))return [text]
  if(space.lines<2)throw Error(overflow)
  const lines:string[]=[]
  let line=''
  for(const word of text.split(/\s+/)){
    const trial=line?line+' '+word:word
    if(fits(trial)){line=trial;continue}
    if(!line||!fits(word)||lines.length+1>=space.lines)throw Error(overflow)
    lines.push(line);line=word
  }
  return [...lines,line]
}
