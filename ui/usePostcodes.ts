import { useEffect, useState } from "react";
import { api, message } from "./api";

type Input = {zip:string; address:string};
type Check = {status:string; message:string; suggested:string; error:boolean; shippingArea?:string};
const key = ({zip,address}:Input) => JSON.stringify([zip,address]);

export function usePostcodes(rows: {delivery:Input}[]) {
  const [results,setResults] = useState<Map<string,Check>>(new Map());
  const inputs = JSON.stringify([...new Map(rows.map(({delivery}) =>
    [key(delivery), {zip:delivery.zip,address:delivery.address}] as const)).values()]
    .filter(r=>r.zip || r.address));
  useEffect(()=>{
    let current = true;
    const timer = window.setTimeout(async ()=>{
      const entries:Input[] = JSON.parse(inputs);
      const next = new Map<string,Check>();
      for(let i=0;i<entries.length && current;i+=500) {
        const batch = entries.slice(i,i+500);
        try {
          const checks:Check[] = await api("public/postcodes/check",batch);
          batch.forEach((r,j)=>next.set(key(r),checks[j]));
        } catch(e) {
          batch.forEach(r=>next.set(key(r),{status:"unavailable",message:message(e),suggested:"",error:false}));
        }
      }
      if(current) setResults(next);
    },400);
    return ()=>{current=false; window.clearTimeout(timer);};
  },[inputs]);
  return (row:Input)=>results.get(key(row));
}
