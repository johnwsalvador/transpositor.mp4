/* Motor de acordes (do app de repertório): entende a cifra e calcula posições no violão e na viola. */
var ACORDES=(function(){
  var PC={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11};
  var NS=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],NB=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  function pcDe(n){var m=/^([A-G])([#b]?)/.exec(n);if(!m)return -1;return (PC[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)+12)%12;}
  /* devolve {raiz,baixo,int:[intervalos],nomes} ou null */
  function analisar(txt){
    var t=(txt||'').trim().replace(/[()]/g,function(c){return c;}).replace(/\s+/g,'');
    var m=/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(t);if(!m)return null;
    var raiz=pcDe(m[1]),q=m[2]||'',baixo=m[3]?pcDe(m[3]):raiz,usaB=/b/.test(m[1].slice(1))||(m[3]&&/b/.test(m[3].slice(1)));
    var s=q.replace(/maj/gi,'M').replace(/[()]/g,' ').replace(/\s+/g,' ').trim();
    var ints={0:1},terca=4,quinta=7,set=function(i){ints[i]=1;},tira=function(i){delete ints[i];};
    var menor=/^m(?!aj|M)/.test(s)||/^min/.test(s);if(menor){terca=3;s=s.replace(/^min|^m/,'');}
    if(/^(dim|º|°|o(?![a-z]))/.test(s)){terca=3;quinta=6;var d7=/^(dim|º|°|o)7/.test(s)||/^(º|°)/.test(s);s=s.replace(/^(dim|º|°|o)/,'');if(d7){set(9);s=s.replace(/^7/,'');}}
    if(/^ø/.test(s)){terca=3;quinta=6;set(10);s=s.slice(1);}
    if(/^(aug|\+)/.test(s)){quinta=8;s=s.replace(/^(aug|\+)/,'');}
    var sus=0;
    if(/sus2/.test(s)){sus=2;s=s.replace('sus2','');}else if(/sus4?/.test(s)){sus=5;s=s.replace(/sus4?/,'');}
    /* números e alterações */
    var resto=s.replace(/add/g,' add ');
    var toks=resto.match(/add|M|[#b+\-]?\d+|[#b+\-]/g)||[];
    var tem7=false,addMode=false;
    for(var i=0;i<toks.length;i++){var k=toks[i];
      if(k==='add'){addMode=true;continue;}
      if(k==='M'){ /* 7M / M7 */ set(11);tem7=true;if(toks[i+1]==='7')i++;continue;}
      var mm=/^([#b+\-]?)(\d+)$/.exec(k);if(!mm)continue;var ac=mm[1],n=+mm[2];
      if(n===7){ if(toks[i+1]==='M'){set(11);i++;}else if(ac==='+'){set(11);} else set(10); tem7=true;continue;}
      if(n===5){ if(ac==='b'||ac==='-')quinta=6;else if(ac==='#'||ac==='+')quinta=8;else if(!toks.length||toks.length===1){/* power chord */ terca=null;} continue;}
      if(n===6){set(9);continue;}
      if(n===9||n===2){var v=ac==='b'||ac==='-'?13:ac==='#'||ac==='+'?15:14;if(n===2&&!ac){sus=sus||0;set(2);}else set(v);continue;}
      if(n===4||n===11){ if(ac==='#'||ac==='+'){set(6);continue;} if(n===4&&!addMode){sus=5;continue;} set(17);continue;}
      if(n===13){set(ac==='b'||ac==='-'?20:21);if(!tem7)set(10);continue;}
      addMode=false;
    }
    if(/^9|^7\s*9/.test(q.replace(/[()]/g,''))&&false){}
    if(sus)terca=null,set(sus===2?2:5);
    if(terca!==null)set(terca);set(quinta);
    if(terca===null&&!sus&&/^5$/.test(s.trim()))tira(4);
    var lista=Object.keys(ints).map(Number).sort(function(a,b){return a-b;});
    var nm=usaB?NB:NS;
    return {nome:t,raiz:raiz,baixo:baixo,int:lista,pcs:lista.map(function(i){return (raiz+i)%12;}),
      nomes:lista.map(function(i){return nm[(raiz+i)%12];}),nomeBaixo:nm[baixo],quinta:quinta,usaB:usaB};
  }
  var AFIN=[40,45,50,55,59,64];
  function posicoesViolao(a,max){
    if(!a)return [];
    var pcs={},req={},n=0;a.int.forEach(function(i){var pc=(a.raiz+i)%12;pcs[pc]=1;});
    pcs[a.baixo]=1;
    a.int.forEach(function(i){var pc=(a.raiz+i)%12;if(i%12===a.quinta%12&&a.int.length>=4)return;if(i%12===7&&a.int.length>=4)return;req[pc]=1;});
    req[a.baixo]=1;var nreq=Object.keys(req).length;
    var achados=[],vistos={};
    for(var p=0;p<=10;p++){
      var opts=AFIN.map(function(base){var o=['x'];
        for(var f=(p===0?0:p);f<=p+3;f++)if(pcs[(base+f)%12])o.push(f);
        if(p>0&&pcs[base%12])o.push(0);return o;});
      (function rec(s,cur){
        if(s===6){avaliar(cur.slice(),p);return;}
        for(var j=0;j<opts[s].length;j++){cur.push(opts[s][j]);rec(s+1,cur);cur.pop();}
      })(0,[]);
    }
    function avaliar(v,p){
      var soam=[],i;for(i=0;i<6;i++)if(v[i]!=='x')soam.push(i);
      if(soam.length<Math.min(4,nreq+1)&&!(soam.length>=3&&nreq<=2))return;
      var primeiro=soam[0];if((AFIN[primeiro]+v[primeiro])%12!==a.baixo)return;
      var mutInt=0;for(i=primeiro;i<6;i++)if(v[i]==='x')mutInt++;
      if(mutInt>1)return;if(v[5]==='x'&&mutInt)return;
      var tem={};soam.forEach(function(s){tem[(AFIN[s]+v[s])%12]=1;});
      for(var r in req)if(!tem[r])return;
      var fr=soam.filter(function(s){return v[s]>0;}),mn=99,mx=0;fr.forEach(function(s){mn=Math.min(mn,v[s]);mx=Math.max(mx,v[s]);});
      if(!fr.length){mn=0;mx=0;}
      if(mx-mn>3)return;
      var naMin=fr.filter(function(s){return v[s]===mn;}),pest=false,dedos;
      if(naMin.length>=2){var a0=naMin[0],a1=naMin[naMin.length-1],ok=true;for(i=a0;i<=a1;i++)if(v[i]!=='x'&&v[i]<mn)ok=false;pest=ok&&a1-a0>=2;}
      dedos=pest?1+fr.filter(function(s){return v[s]>mn;}).length:fr.length;
      if(dedos>4)return;
      var abertas=soam.filter(function(s){return v[s]===0;}).length;
      if(mn>0&&abertas&&p>0&&mn>4)return;
      /* corda solta "ensanduichada" entre cordas presas soa estranho */
      var sanduiche=0;for(i=0;i<6;i++)if(v[i]===0){var abaixo=false,acima=false,j;for(j=0;j<i;j++)if(v[j]!=='x'&&v[j]>0)abaixo=true;for(j=i+1;j<6;j++)if(v[j]!=='x'&&v[j]>0)acima=true;if(abaixo&&acima)sanduiche++;}
      if(mx<=3)sanduiche=0;if(abertas&&mx>4)sanduiche+=abertas;
      var fora=0;if(pest){for(i=0;i<6;i++)if(v[i]!=='x'&&v[i]>mn&&(i<naMin[0]||i>naMin[naMin.length-1]))fora++;}
      var pos=(mx<=3&&abertas)?0:mn;
      var sc=pos*0.9+dedos*0.5+(mx-mn)*0.4+(6-soam.length)*0.6+mutInt*3+(pest?0.5:0)-abertas*0.3+sanduiche*0.9+fora*0.7;
      /* qualidade: terça/raiz no agudo soam melhor; evita repetir só a quinta */
      var chave=v.join('');if(vistos[chave])return;vistos[chave]=1;
      achados.push({casas:v,pestana:pest?mn:0,score:sc,inicio:mn});
    }
    achados.sort(function(x,y){return x.score-y.score;});
    var res=[],posUsadas=[];
    for(var k=0;k<achados.length&&res.length<(max||4);k++){var c=achados[k],perto=posUsadas.some(function(q){return Math.abs(q-c.inicio)<2;});
      if(res.length&&perto&&res.length<1)continue;
      if(perto&&res.length)continue;res.push(c);posUsadas.push(c.inicio);}
    return res;
  }
  /* viola caipira: 5 pares de cordas (da 5ª para a 1ª) */
  var VIOLA={
    cebolao_mi:{nome:'Cebolão em Mi',cordas:[47,52,56,59,64],rot:['Si','Mi','Sol#','Si','Mi']},
    cebolao_re:{nome:'Cebolão em Ré',cordas:[45,50,54,57,62],rot:['Lá','Ré','Fá#','Lá','Ré']},
    rio_abaixo:{nome:'Rio Abaixo',cordas:[43,50,55,59,62],rot:['Sol','Ré','Sol','Si','Ré']}
  };
  function posicoesViola(a,max,afinNome){
    if(!a)return [];var AF=(VIOLA[afinNome]||VIOLA.cebolao_mi).cordas,N=AF.length;
    var pcs={},req={};a.int.forEach(function(i){pcs[(a.raiz+i)%12]=1;});pcs[a.baixo]=1;
    a.int.forEach(function(i){var pc=(a.raiz+i)%12;if(i%12===a.quinta%12&&a.int.length>=4)return;req[pc]=1;});req[a.baixo]=1;
    var achados=[],vistos={};
    for(var p=0;p<=10;p++){
      var opts=AF.map(function(base,idx){var o=idx===0?['x']:[];
        for(var f=(p===0?0:p);f<=p+3;f++)if(pcs[(base+f)%12])o.push(f);
        if(p>0&&pcs[base%12])o.push(0);return o;});
      (function rec(s2,cur){if(s2===N){avaliar(cur.slice());return;}
        for(var j=0;j<opts[s2].length;j++){cur.push(opts[s2][j]);rec(s2+1,cur);cur.pop();}})(0,[]);
    }
    function avaliar(v){
      var soam=[],i;for(i=0;i<N;i++)if(v[i]!=='x')soam.push(i);if(soam.length<4)return;
      var tem={};soam.forEach(function(q){tem[(AF[q]+v[q])%12]=1;});for(var r in req)if(!tem[r])return;
      var fr=soam.filter(function(q){return v[q]>0;}),mn=99,mx=0;fr.forEach(function(q){mn=Math.min(mn,v[q]);mx=Math.max(mx,v[q]);});
      if(!fr.length){mn=0;mx=0;}if(mx-mn>3)return;
      var naMin=fr.filter(function(q){return v[q]===mn;}),pest=false;
      if(naMin.length>=2){var a0=naMin[0],a1=naMin[naMin.length-1],ok=true;for(i=a0;i<=a1;i++)if(v[i]!=='x'&&v[i]<mn)ok=false;pest=ok&&a1-a0>=1;}
      var dedos=pest?1+fr.filter(function(q){return v[q]>mn;}).length:fr.length;if(dedos>4)return;
      var abertas=soam.filter(function(q){return v[q]===0;}).length;if(abertas&&mx>5)return;
      var grave=(AF[soam[0]]+v[soam[0]])%12,pos=(mx<=3&&abertas)?0:mn;
      var sc=pos*0.9+dedos*0.5+(mx-mn)*0.45+(N-soam.length)*1.2+(pest?0.2:0)-abertas*0.2
        +(grave!==a.baixo?(a.baixo!==a.raiz?2:0.4):0);
      var chave=v.join(',');if(vistos[chave])return;vistos[chave]=1;
      achados.push({casas:v,pestana:pest?mn:0,score:sc,inicio:mn});
    }
    achados.sort(function(x,y){return x.score-y.score;});
    var res=[],us=[];for(var k=0;k<achados.length&&res.length<(max||4);k++){var c=achados[k];
      if(us.some(function(q){return Math.abs(q-c.inicio)<2;}))continue;res.push(c);us.push(c.inicio);}
    return res;
  }
  /* posições clássicas: abertas (por nome) e pestanas móveis (formato E e formato A) */
  var ABERTAS={
    '0|0,4,7':'x32010','2|0,4,7':'xx0232','4|0,4,7':'022100','7|0,4,7':'320003','9|0,4,7':'x02220',
    '9|0,3,7':'x02210','2|0,3,7':'xx0231','4|0,3,7':'022000',
    '4|0,4,7,10':'020100','9|0,4,7,10':'x02020','2|0,4,7,10':'xx0212','7|0,4,7,10':'320001','0|0,4,7,10':'x32310','11|0,4,7,10':'x21202',
    '9|0,3,7,10':'x02010','4|0,3,7,10':'022030','2|0,3,7,10':'xx0211',
    '0|0,4,7,11':'x32000','9|0,4,7,11':'x02120','2|0,4,7,11':'xx0222','5|0,4,7,11':'xx3210','7|0,4,7,11':'320002',
    '9|0,5,7':'x02230','2|0,5,7':'xx0233','4|0,5,7':'022200',
    '0|0,2,4,7':'x32030','2|0,2,4,7':'xx0230','9|0,2,4,7':'x02420','7|0,2,4,7':'300003','4|0,2,4,7':'024100',
    '4|0,5,7,10':'020200','9|0,5,7,10':'x02030','2|0,5,7,10':'xx0213',
    '9|0,4,7,9':'x02222','0|0,4,7,9':'x32210','2|0,4,7,9':'xx0202','4|0,4,7,9':'022120'
  };
  var BAIXO_ABERTO={'2|0,4,7|6':'200232','7|0,4,7|11':'x20003','0|0,4,7|4':'032010','9|0,4,7|1':'x4222x','0|0,4,7|7':'332010',
    '4|0,4,7|8':'4x2100','5|0,4,7|9':'x03211','7|0,4,7|2':'xx0003','2|0,4,7|9':'x00232','9|0,3,7|7':'302210','9|0,4,7|4':'002220',
    '4|0,3,7|11':'x22000','2|0,2,4,7|6':'200230','0|0,4,7,11|4':'032000','7|0,4,7|5':'120003','9|0,3,7|0':'x32210'};
  var MOVEIS={ /* [corda da raiz, casas relativas à casa da raiz] */
    '0,4,7':[[0,[0,2,2,1,0,0]],[1,['x',0,2,2,2,0]]],
    '0,3,7':[[0,[0,2,2,0,0,0]],[1,['x',0,2,2,1,0]]],
    '0,4,7,10':[[0,[0,2,0,1,0,0]],[1,['x',0,2,0,2,0]]],
    '0,3,7,10':[[0,[0,2,0,0,0,0]],[1,['x',0,2,0,1,0]]],
    '0,4,7,11':[[0,[0,'x',1,1,0,'x']],[1,['x',0,2,1,2,0]]],
    '0,5,7':[[0,[0,2,2,2,0,0]],[1,['x',0,2,2,3,0]]],
    '0,5,7,10':[[0,[0,2,0,2,0,0]],[1,['x',0,2,0,3,0]]],
    '0,3,6,10':[[0,[0,'x',0,0,-1,'x']],[1,['x',0,1,0,1,'x']]],
    '0,3,6,9':[[1,['x',0,1,-1,1,'x']],[0,[0,'x',-1,0,-1,'x']]],
    '0,4,7,9':[[0,[0,'x',-1,1,0,'x']],[1,['x',0,2,2,2,2]]],
    '0,3,7,9':[[1,['x',0,2,-1,1,0]]],
    '0,2,4,7,10':[[1,['x',0,-1,0,0,'x']]],
    '0,4,8':[[1,['x',0,-1,-2,-2,'x']]],
    '0,7':[[0,[0,2,'x','x','x','x']],[1,['x',0,2,'x','x','x']]]
  };
  function classicas(a){
    var u={};a.int.forEach(function(i){u[i%12]=1;});var key=Object.keys(u).map(Number).sort(function(x,y){return x-y;}).join(','),res=[];
    var ab=a.baixo===a.raiz?ABERTAS[a.raiz+'|'+key]:BAIXO_ABERTO[a.raiz+'|'+key+'|'+a.baixo];
    if(ab)res.push(ab.split('').map(function(c){return c==='x'?'x':+c;}));
    if(a.baixo===a.raiz&&MOVEIS[key])MOVEIS[key].forEach(function(mv){
      var corda=mv[0],casa=(a.raiz-AFIN[corda]%12+12)%12;if(casa===0)casa=12;if(casa>9&&casa-12>=1)casa-=12;
      var v=mv[1].map(function(r){return r==='x'?'x':casa+r;});
      if(v.some(function(x){return x!=='x'&&x<0;})){casa+=12;v=mv[1].map(function(r){return r==='x'?'x':casa+r;});}
      if(v.every(function(x){return x==='x'||x<=15;}))res.push(v);});
    return res.map(function(v){var fr=v.filter(function(x){return x!=='x'&&x>0;}),mn=fr.length?Math.min.apply(null,fr):0;
      var naMin=[];v.forEach(function(x,i){if(x===mn)naMin.push(i);});
      return {casas:v,pestana:(naMin.length>=2&&naMin[naMin.length-1]-naMin[0]>=2&&v.every(function(x,i){return i<naMin[0]||i>naMin[naMin.length-1]||x==='x'||x>=mn;}))?mn:0,inicio:mn};});
  }
  function posicoes(a,max){if(!a)return [];var c=classicas(a),r=c.slice(),vis={};
    c.forEach(function(x){vis[x.casas.join(',')]=1;});
    posicoesViolao(a,6).forEach(function(x){if(x.score>8)return;if(!vis[x.casas.join(',')]&&!r.some(function(y){return Math.abs(y.inicio-x.inicio)<2;})){r.push(x);vis[x.casas.join(',')]=1;}});
    var nc=c.length,ab=c.length&&a.baixo===a.raiz&&ABERTAS[a.raiz+'|'+Object.keys((function(){var u={};a.int.forEach(function(i){u[i%12]=1;});return u;})()).map(Number).sort(function(x,y){return x-y;}).join(',')]?1:(a.baixo!==a.raiz&&c.length?1:0);
    var moveis=r.slice(ab,nc).sort(function(x,y){return x.inicio-y.inicio;});
    return r.slice(0,ab).concat(moveis,r.slice(nc)).slice(0,max||4);}
  return {analisar:analisar,violao:posicoes,viola:posicoesViola,VIOLA:VIOLA,calcular:posicoesViolao,NS:NS,NB:NB};
})();
