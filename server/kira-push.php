<?php
// This endpoint only accepts authenticated POSTs from the private workspace queue.
declare(strict_types=1);
ini_set('display_errors','0');
header('Cache-Control: no-store');
header('Content-Type: application/json');
function stopPush(int $code): never { http_response_code($code);exit; }
if ($_SERVER['REQUEST_METHOD']!=='POST') stopPush(404);
if ((int)($_SERVER['CONTENT_LENGTH']??0)>70000) stopPush(413);
function b64(string $s):string {return rtrim(strtr(base64_encode($s),'+/','-_'),'=');}
function rawKey(string $s,int $size):string {
  $b=base64_decode(strtr($s,'-_','+/'),true);
  if($b===false || strlen($b)!==$size) throw new InvalidArgumentException();
  return $b;
}
function ecKey(){return openssl_pkey_new(['private_key_type'=>OPENSSL_KEYTYPE_EC,'curve_name'=>'prime256v1']);}
function point($key):string {
  $ec=openssl_pkey_get_details($key)['ec'];
  return "\x04".str_pad($ec['x'],32,"\0",STR_PAD_LEFT).str_pad($ec['y'],32,"\0",STR_PAD_LEFT);
}
function signingKey(){
  $dir=dirname(__DIR__,2);
  if(basename($dir)!=='kira-studios.com'||basename(dirname(__DIR__))!=='public_html'||basename(__DIR__)!=='workspace') throw new RuntimeException();
  $file=$dir.'/.workspace-webpush-v1.pem';
  umask(0077);
  $h=fopen($file,'c+');
  if(!$h||!flock($h,LOCK_EX)) throw new RuntimeException();
  try{
    $s=stream_get_contents($h);
    if($s===''){
      $key=ecKey();
      if(!$key||!openssl_pkey_export($key,$s)||fwrite($h,$s)!==strlen($s)||!fflush($h)) throw new RuntimeException();
    }
    $key=openssl_pkey_get_private($s);
    if(!$key) throw new RuntimeException();
    return $key;
  }finally{fclose($h);}
}
function vapid($key,string $origin):string {
  $header=b64('{"typ":"JWT","alg":"ES256"}');
  $body=$header.'.'.b64(json_encode(['aud'=>$origin,'exp'=>time()+3600,'sub'=>'mailto:info@kira-studios.com'],JSON_THROW_ON_ERROR));
  if(!openssl_sign($body,$signature,$key,OPENSSL_ALGO_SHA256)) throw new RuntimeException();
  $offset=2;$rs='';
  for($i=0;$i<2;$i++){
    if(ord($signature[$offset++])!==2)throw new RuntimeException();
    $length=ord($signature[$offset++]);
    $rs.=str_pad(ltrim(substr($signature,$offset,$length),"\0"),32,"\0",STR_PAD_LEFT);
    $offset+=$length;
  }
  if(strlen($rs)!==64)throw new RuntimeException();
  return 'vapid t='.$body.'.'.b64($rs).', k='.b64(point($key));
}
// RFC 8291 / RFC 8188. A fresh sender key, salt and one final record per push.
function encryptPush(array $item):string {
  $ua=rawKey($item['p256dh'],65);$auth=rawKey($item['auth'],16);
  if($ua[0]!=="\x04")throw new InvalidArgumentException();
  $der=hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200').$ua;
  $receiver=openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($der),64,"\n")."-----END PUBLIC KEY-----\n");
  if(!$receiver)throw new InvalidArgumentException();
  $key=ecKey();$as=point($key);$salt=random_bytes(16);
  $shared=openssl_pkey_derive($receiver,$key,32);
  if(!$shared)throw new InvalidArgumentException();
  $ikm=hash_hkdf('sha256',$shared,32,"WebPush: info\0".$ua.$as,$auth);
  $cek=hash_hkdf('sha256',$ikm,16,"Content-Encoding: aes128gcm\0",$salt);
  $iv=hash_hkdf('sha256',$ikm,12,"Content-Encoding: nonce\0",$salt);
  $plain=json_encode($item['data'],JSON_THROW_ON_ERROR);
  if(strlen($plain)>1000)throw new InvalidArgumentException();
  $out=openssl_encrypt($plain."\x02",'aes-128-gcm',$cek,OPENSSL_RAW_DATA,$iv,$tag);
  if($out===false)throw new RuntimeException();
  return $salt.pack('NC',4096,65).$as.$out.$tag;
}
function destination(string $url):string {
  if(strlen($url)>2048 || !preg_match('~\Ahttps://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com|[a-z0-9-]+\.notify\.windows\.com\.cn)/[a-zA-Z0-9:._/?=&%+-]{8,}\z~D',$url,$m))throw new InvalidArgumentException();
  return 'https://'.$m[1];
}
try {
  $request=json_decode(file_get_contents('php://input',false,null,0,70001),true,10);
  if(!is_string($request['token']??null)||!hash_equals('WORKSPACE_TOKEN_SHA256',hash('sha256',$request['token'])))stopPush(404);
  $key=signingKey();
  if(($request['op']??'')==='check'){
    $peer=ecKey();
    $fake=['auth'=>b64(random_bytes(16)),'p256dh'=>b64(point($peer)),'data'=>['kind'=>'test']];
    if(!function_exists('curl_multi_init')||!function_exists('curl_multi_exec')||strlen(encryptPush($fake))<110||!vapid($key,'https://fcm.googleapis.com'))stopPush(503);
    echo json_encode(['key'=>b64(point($key))]);exit;
  }
  $batch=$request['batch']??[];
  if(!is_array($batch)||!count($batch)||count($batch)>16)stopPush(400);
  $multi=curl_multi_init();$calls=[];$out=[];$jwt=[];
  foreach($batch as $item){
    $id=(string)$item['id'];
    try{
      $url=$item['url'];$origin=destination($url);
      $jwt[$origin]??=vapid($key,$origin);
      $body=encryptPush($item);
      $c=curl_init($url);
      curl_setopt_array($c,[
        CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_FOLLOWLOCATION=>false,
        CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_RETURNTRANSFER=>true,
        CURLOPT_CONNECTTIMEOUT_MS=>1800,CURLOPT_TIMEOUT_MS=>3700,
        CURLOPT_HTTPHEADER=>['Authorization: '.$jwt[$origin],'Content-Type: application/octet-stream','Content-Encoding: aes128gcm',
         'TTL: '.max(1,min(21600,(int)$item['ttl'])),'Urgency: high','Topic: '.substr(hash('sha256',$id),0,30)]
      ]);
      curl_multi_add_handle($multi,$c);$calls[$id]=$c;
    }catch(InvalidArgumentException $e){$out[$id]=400;}
  }
  do{
    $result=curl_multi_exec($multi,$running);
    if($running&&$result===CURLM_OK&&curl_multi_select($multi,0.25)===-1)usleep(10000);
  }while($running&&$result===CURLM_OK);
  foreach($calls as $id=>$c){
    $out[$id]=(int)curl_getinfo($c,CURLINFO_RESPONSE_CODE);
    curl_multi_remove_handle($multi,$c);
  }
  curl_multi_close($multi);
  echo json_encode((object)$out,JSON_THROW_ON_ERROR);
} catch(Throwable $e){stopPush(503);}
