const shapes={
search:'<circle cx="10.5" cy="10.5" r="7.4"/><path d="m16 16 5 5"/>',
settings:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
plus:'<path d="M5 12h14M12 5v14"/>',close:'<path d="m5 5 14 14M5 19 19 5"/>',
arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',back:'<path d="m15 5-7 7 7 7"/>',
lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.4M3 12h.4M3 19h.4"/>',
grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
bookmark:'<path d="M5.5 4q0-1 1-1h11q1 0 1 1v17L12 17l-6.5 4Z"/>',
down:'<path d="m6 9 6 6 6-6"/>',
book:'<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
more:'<circle cx="5" cy="12" r=".85"/><circle cx="12" cy="12" r=".85"/><circle cx="19" cy="12" r=".85"/>'
}
export const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" aria-hidden="true">'+shapes[k]+'</svg>'
const pine=(x,y,h,c)=>'<path transform="translate('+x+' '+y+') scale('+h/100+')" fill="'+c+'" d="M0-100l-8 30 4-2-11 23 8-4-13 25 10-4-15 25 22-5v14h6v-14l22 5-15-25 10 4L7-53l8 4L4-72l4 2Z"/>'
const birds='<g stroke="#354e43" fill="none" stroke-width="1.45" stroke-linecap="round"><path d="M122 47q5 0 8 4 1-5 7-7m-31-5q4-1 6 2 2-4 5-4m24-10q4 0 6 3 1-4 6-5"/></g>'
const lake='<circle fill="#e78952" cx="116" cy="81" r="31"/>'+birds+
'<path fill="#a8b5a0" d="M0 111L29 84l15 9 18-18 44 32 39-25 9 2 28-25 30 21v115H0"/>'+
'<path fill="#6d9283" d="M0 117l28-18 23 10 17-10 46 18 78-31 29 31v77H0"/>'+
'<path fill="#e4d9ae" d="M0 119h200v81H0"/>'+
'<path fill="#3c7064" d="M200 89l-20 12-22 3-34 11-35 7 62 2 49 5M0 107l75 13-34 5 65 5-54 4 7 7 61 8L0 155"/>'+
'<path fill="#e7a865" d="M109 124h13l-5 2 8 1-16 2 15 2-24 1 26 2-17 2 22 3-27 1 15-2-15-1 8-2-9-2 9-2-6-3 8-1Z"/>'+
'<path fill="#21574c" d="M0 133l25 6 60 11 30 19 41 4 44-32v60H0"/>'+
Array.from({length:25},(_,i)=>pine(i*3.6,140+i*.85,29+18*Math.sin(i*7.8),'#21574c')).join('')+
'<path fill="#113e37" d="M200 132l-18-1-17 12-23 1-25 9-11 12-29 5-29 30h159"/>'+
Array.from({length:24},(_,i)=>pine(201-i*4,134+i*1.52,Math.max(10,70-i*2+Math.cos(i*17)*24),'#113e37')).join('')+
pine(177,141,93,'#103b35')+pine(150,157,72,'#103b35')
const sea='<circle cx="127" cy="83" r="32" fill="#ffe5ad"/>'+birds+
'<path fill="#eebc84" d="M0 102Q83 113 200 98V200H0"/><path fill="#789ea0" d="M0 112h200v88H0"/><path fill="#32627a" d="M0 118L87 148l91-20 25-16v92H0"/>'+
Array.from({length:16},(_,i)=>'<path stroke="#f8e8c1" fill="none" d="M'+(78+68*Math.cos(i*1.7))+' '+(113+i*5)+'q15 2 36 0"/>').join('')+
'<path fill="#fdf1cd" d="M109 130l28-42v42m4-31v31h15Z"/><path fill="#743f33" d="M103 133h58l-12 6h-34Z"/><path fill="#183d51" d="M0 135q34-4 68 27l39 4 41 38H0Z"/><path fill="#ea9868" d="M20 158l11-84 10 2 13 87Z"/><path fill="#fbecce" d="M27 102h18l2 17H25m-1 11h25l2 16H22Z"/><path fill="#2a3a45" d="M25 74h22v7H25m0-13 11-9 11 9Z"/><path fill="#fff5de" d="M30 68h12v6H30z"/>'
const clock='<path fill="#bd6642" d="M-12 200V105C-12 16 84 10 84 100V200"/><path fill="#e5a25e" d="M200 200V76C165 54 105 80 105 126V200"/><path fill="#924b37" d="M0 189l203-41v60H0Z"/><circle cx="97" cy="115" r="47" fill="#304f48"/><circle cx="97" cy="115" r="41" fill="#f7e4bf"/>'+
Array.from({length:12},(_,i)=>'<path transform="rotate('+30*i+' 97 115)" stroke="#814f32" stroke-width="2" d="M97 79v5"/>').join('')+
'<path stroke="#284941" stroke-width="3" fill="none" d="M77 103l20 12 13-29"/><circle cx="97" cy="115" r="4" fill="#ce7848"/><path fill="#284941" d="M75 155l-6 13h7l6-11m28-1 9 11h6l-7-14"/>'
export function scene(n,hero=false){
  const k=n%3
  return '<svg class="scene" viewBox="'+(hero?'0 0 200 200':'32 0 136 200')+'" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="200" fill="'+['#f1e2be','#eca47a','#efd49e'][k]+'"/>'+[lake,sea,clock][k]+'</svg>'
}
