'use strict';
function compareCollectionItems(a,b,mode){
 const title=()=>a.Title.localeCompare(b.Title,'pt-BR');
 if(mode==='rating')return ((b.Rating??-1)-(a.Rating??-1))||title();
 if(mode==='releaseRecent'||mode==='releaseOld'){
  const date=item=>{const value=item.ReleaseDate,year=value?.year,month=value?.month;return Number.isInteger(year)&&year>=1&&year<=9999?{year,month:Number.isInteger(month)&&month>=1&&month<=12?month:null}:null;};
  const left=date(a),right=date(b),direction=mode==='releaseRecent'?-1:1;
  if(!left||!right)return left?-1:right?1:title();
  if(left.year!==right.year)return (left.year-right.year)*direction;
  // Dentro do mesmo ano, os lançamentos com mês conhecido vêm primeiro.
  if(left.month===null||right.month===null)return left.month!==null?-1:right.month!==null?1:title();
  return (left.month-right.month)*direction||title();
 }
 if(mode==='recent'||mode==='old'){
  const stamp=item=>{const value=item.AddedAt?Date.parse(item.AddedAt):NaN;return Number.isFinite(value)?value:null;},left=stamp(a),right=stamp(b);
  if(left===null||right===null)return left!==null?-1:right!==null?1:title();
  return (left-right)*(mode==='recent'?-1:1)||title();
 }
 return title();
}
