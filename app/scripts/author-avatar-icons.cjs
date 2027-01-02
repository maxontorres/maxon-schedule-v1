// Pixel-art authoring helpers. Outputs editable 32 x 32 palette grids.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const palette = {K:'#111015',H:'#19191e',h:'#4b4b60',S:'#edb183',s:'#bf7f56',B:'#48332e',W:'#fff1d5',T:'#29292f',t:'#484850',P:'#626272',p:'#3e3e49',A:'#f3bb46',a:'#b77628',C:'#6fc9d0',c:'#328aab',R:'#cf5058',r:'#87333d',G:'#70a477'};
let g;
function rect(x,y,w,h,c){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)if(g[j]&&i>=0&&i<32)g[j][i]=c;}
function box(x,y,w,h,c){rect(x,y,w,h,'K');rect(x+1,y+1,w-2,h-2,c);}
function stamp(x,y,rows){rows.forEach((r,j)=>[...r].forEach((c,i)=>{if(c!=='.')rect(x+i,y+j,1,1,c);}));}
function head(x=9,y=3,sleep=false){
 stamp(x,y,['.....KKK......','..KKKHHHKK....','.KHHHhhHHHKK..','KHHhhHHHhhHHK.','KHHHHHHHHHHHK.','.KHSSSHHHSSHK.','.KSSSSSSSSSSK.','KsSKKSSSKKSsK.','KsSSSSSSSSSsK.','.KSSSSsSSSSK..','.KSSBBBBBSSK..','..KBBSSSBBK...','...KBBBBBK....','....KKKKK.....']);
 if(sleep){rect(x+3,y+7,3,1,'B');rect(x+8,y+7,3,1,'B');}else{rect(x+4,y+7,1,2,'W');rect(x+9,y+7,1,2,'W');}
}
function body({shirt=true,arms=true}={}){
 box(8,17,16,12,shirt?'T':'S');rect(10,18,3,2,shirt?'t':'s');rect(19,18,3,2,shirt?'t':'s');
 rect(13,16,6,3,'S');rect(15,17,3,1,'s');
 if(arms){box(5,19,4,10,'S');box(23,19,4,10,'S');rect(6,24,2,3,'s');rect(24,24,2,3,'s');}
 box(8,28,7,4,'P');box(17,28,7,4,'P');rect(9,28,14,1,'p');
 if(!shirt){rect(15,21,1,5,'s');rect(10,23,4,1,'s');rect(18,23,4,1,'s');}
}
function avatar(opts){body(opts);head();}
function dumbbell(x,y){rect(x,y+3,10,2,'h');box(x,y,3,8,'P');box(x+7,y,3,8,'P');}
function cup(x,y){box(x,y,8,7,'W');rect(x+1,y+1,6,1,'B');box(x+7,y+1,4,4,'W');rect(x+8,y+2,2,2,'.');rect(x+2,y-4,1,2,'h');rect(x+5,y-3,1,2,'h');}
function save(name,desc,draw){g=Array.from({length:32},()=>Array(32).fill('.'));draw();fs.writeFileSync(path.join(root,'art','icons',name+'.txt'),`# ${desc}. Avatar reference: main-avatar.png.\n`+Object.entries(palette).map(([k,v])=>`${k} = ${v}`).join('\n')+'\n\n'+g.map(r=>r.join('')).join('\n')+'\n');}
save('wake','Shirtless morning stretch, closed eyes and yawn',()=>{
 body({shirt:false,arms:false});
 stamp(2,2,['.KKK..','KSSsK.','KSSsK.','.KSsK.','.KSsK.','.KSsK.','.KSsK.','..KSsK','..KSsK','..KSsK','..KSsK','..KSsK','..KSsK','...KSS','...KSS','....KS']);
 // Mirror the raised arm around the torso.
 for(let y=0;y<19;y++)for(let x=0;x<9;x++)if(g[y][x]!=='.')g[y][31-x]=g[y][x];
 head(9,4,true);box(14,14,4,4,'B');rect(15,15,2,1,'r');
});
save('coffee','Avatar drinking morning coffee',()=>{avatar();cup(20,19);rect(20,24,4,2,'S');});
save('shaker','Avatar holding a protein shaker',()=>{avatar();box(22,18,8,12,'C');box(23,15,6,4,'p');rect(25,21,1,6,'W');rect(21,24,3,3,'S');});
save('utensils','Avatar with a meal and fork',()=>{avatar();box(4,24,24,6,'W');rect(7,25,8,2,'G');rect(16,25,8,2,'a');rect(3,17,1,9,'h');rect(1,17,1,4,'h');rect(5,17,1,4,'h');rect(1,20,5,1,'h');});
save('snack','Avatar holding a banana',()=>{avatar();stamp(22,19,['....KK..','...KASK.','..KAAK..','.KAAK...','KAAK....','KAAK....','.KAAKK..','..KAAAK.','...KKK..']);rect(21,26,3,2,'S');});
save('shower','Shirtless avatar with a towel and shower spray',()=>{avatar({shirt:false});box(9,27,14,5,'C');rect(11,28,2,4,'c');rect(1,1,7,2,'h');rect(1,2,2,5,'h');rect(1,6,7,2,'h');for(let y=10;y<23;y+=4){rect(2,y,1,2,'C');rect(6,y-1,1,2,'C');}});
save('care','Evening wash with towel and soap',()=>{avatar({shirt:false});box(9,27,14,5,'C');box(20,22,10,6,'W');rect(22,23,5,1,'C');rect(24,16,2,2,'C');rect(29,19,2,2,'C');});
save('briefcase','Avatar working at a laptop',()=>{avatar();box(3,20,26,11,'p');rect(5,22,22,6,'h');rect(14,24,4,2,'C');rect(1,30,30,2,'K');});
save('book','Avatar teaching beside a chalkboard',()=>{box(1,2,13,18,'a');rect(2,3,11,16,'G');rect(4,6,6,1,'W');rect(4,9,8,1,'W');rect(4,12,5,1,'W');body();head(15,5);rect(6,20,8,3,'S');rect(5,15,1,7,'a');box(17,25,13,7,'C');rect(23,26,1,5,'W');});
save('bag','Avatar packing a bag for tomorrow',()=>{avatar();box(18,22,13,10,'a');box(21,19,6,5,'a');rect(22,20,4,2,'.');rect(19,23,2,8,'A');rect(23,26,4,2,'K');rect(17,24,4,3,'S');});
save('finish','Avatar leaving with a book bag',()=>{avatar();rect(20,18,2,10,'a');box(21,24,10,8,'a');rect(23,27,6,1,'A');rect(3,18,1,7,'G');rect(1,21,3,1,'G');rect(4,20,3,1,'G');});
save('screens-off','Avatar putting the phone away',()=>{avatar();box(22,17,8,13,'p');rect(24,19,4,7,'h');rect(25,27,2,1,'W');for(let i=0;i<12;i++)rect(19+i,27-i,2,2,'R');});
save('moon','Avatar asleep under a blanket',()=>{box(0,16,32,16,'p');box(3,17,23,8,'W');head(7,10,true);rect(2,25,28,6,'C');rect(2,25,28,2,'c');stamp(24,2,['.AAAA.','....A.','...A..','..A...','.AAAA.']);stamp(19,7,['.CCC','...C','..C.','.CCC']);});
save('relax','Avatar enjoying a slow morning',()=>{box(2,19,28,13,'G');avatar();cup(21,23);rect(3,28,5,4,'G');rect(26,28,5,4,'G');});
save('dumbbell','Avatar training with dumbbells',()=>{avatar();dumbbell(0,22);dumbbell(22,22);});
save('flex','Avatar doing biceps curls',()=>{avatar({arms:false});box(3,15,5,11,'S');box(24,15,5,11,'S');rect(7,22,3,3,'S');rect(22,22,3,3,'S');dumbbell(0,10);dumbbell(22,10);});
save('glove','Shirtless avatar in a Muay Lao guard',()=>{avatar({shirt:false});box(7,28,18,4,'R');box(2,15,8,9,'R');box(22,12,8,9,'R');rect(3,21,6,2,'W');rect(23,18,6,2,'W');});
save('press','Avatar pressing weights overhead',()=>{avatar({arms:false});box(3,8,5,14,'S');box(24,8,5,14,'S');rect(7,19,3,3,'S');rect(22,19,3,3,'S');dumbbell(0,1);dumbbell(22,1);});
save('pulldown','Avatar pulling a cable bar',()=>{avatar({arms:false});rect(15,0,2,4,'h');rect(2,4,28,2,'h');box(3,5,5,16,'S');box(24,5,5,16,'S');rect(7,18,3,3,'S');rect(22,18,3,3,'S');});
save('squat','Avatar squatting beneath a barbell',()=>{rect(2,14,28,2,'h');box(0,10,4,10,'P');box(28,10,4,10,'P');box(8,17,16,9,'T');rect(11,18,10,2,'t');box(4,24,10,5,'P');box(18,24,10,5,'P');box(4,28,5,4,'p');box(23,28,5,4,'p');box(4,15,4,7,'S');box(24,15,4,7,'S');head(9,2);});
save('leaf','Avatar resting and recovering',()=>{avatar();box(3,26,26,5,'P');rect(14,27,4,2,'S');rect(2,17,2,5,'G');rect(0,19,6,1,'G');});
save('walk','Avatar out walking',()=>{avatar();rect(8,29,7,3,'.');rect(17,29,7,3,'.');box(6,28,9,4,'P');box(19,28,9,4,'P');rect(1,27,3,1,'h');rect(0,30,4,1,'h');});
console.log('Authored avatar icon grids. Run build-pixel-icons.cjs to embed.');

