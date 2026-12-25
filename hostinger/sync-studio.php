<?php
// Install next to workspace-sync.json in kira-private, outside public_html.
// The existing form and its mailer do not depend on this CLI-only worker.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
ini_set('display_errors','0');
umask(0077);

function studioWrite(string $filename, array $state): void {
    $body = json_encode($state, JSON_THROW_ON_ERROR);
    if (file_put_contents($filename.'.tmp',$body,LOCK_EX)!==strlen($body)
        || !rename($filename.'.tmp',$filename)) throw new RuntimeException('state');
}
function studioSend(array $cfg, array $payload): array {
    $ch=curl_init('https://gitrkvuwavgxmmpivglp.supabase.co/rest/v1/rpc/kira_studio_request');
    curl_setopt_array($ch,[
        CURLOPT_POST=>true, CURLOPT_RETURNTRANSFER=>true, CURLOPT_FOLLOWLOCATION=>false,
        CURLOPT_HTTPHEADER=>['Content-Type: application/json','apikey: '.$cfg['publishable'],'x-kira-studio: '.$cfg['secret']],
        CURLOPT_CONNECTTIMEOUT=>5, CURLOPT_TIMEOUT=>12,
        CURLOPT_POSTFIELDS=>json_encode(['p'=>$payload],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)
    ]);
    $body=curl_exec($ch);
    $status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);
    if ($status!==200 || !is_string($body)) throw new RuntimeException('rpc-'.$status);
    return json_decode($body,true,32,JSON_THROW_ON_ERROR);
}
function studioSync(PDO $db,array $cfg,string $statePath,callable $send): array {
    $cursor=['at'=>(int)$cfg['start'],'key'=>''];
    if (is_file($statePath)) $cursor=json_decode(file_get_contents($statePath),true,16,JSON_THROW_ON_ERROR);
    $stmt=$db->prepare('SELECT id,created_at,name,email,phone,audience,purpose,service,message
       FROM collaboration_requests WHERE (created_at>? OR (created_at=? AND id>?))
         AND created_at<=? ORDER BY created_at,id LIMIT 30');
    // A short grace period covers concurrent inserts with identical millisecond timestamps.
    $stmt->execute([$cursor['at'],$cursor['at'],$cursor['key'],(int)floor(microtime(true)*1000)-3000]);
    $rows=$stmt->fetchAll(PDO::FETCH_ASSOC);
    $count=0;
    foreach ($rows as $item) {
        $next=['at'=>(int)$item['created_at'],'key'=>$item['id']];
        unset($item['created_at']);
        if (($send($cfg,$item)['accepted']??false)!==true) throw new RuntimeException('delivery');
        studioWrite($statePath,$next);
        ++$count;
    }
    return ['sent'=>$count];
}
if (realpath($_SERVER['SCRIPT_FILENAME']??'')!==__FILE__) return;
$lock=fopen(__DIR__.'/workspace-sync.lock','c');
if (!$lock || !flock($lock, LOCK_EX|LOCK_NB)) exit;
$status=__DIR__.'/workspace-status.json';
$phase='config';
try {
    $cfg=json_decode(file_get_contents(__DIR__.'/workspace-sync.json'),true,16,JSON_THROW_ON_ERROR);
    if (strlen($cfg['secret'])!==64 || $cfg['start']<1700000000000) throw new RuntimeException('config');
    $phase='read';
    require_once __DIR__.'/../public_html/_app/bootstrap.php';
    $source=db();
    $phase='validate';
    // Confirm the same server-side form validation and delivery path without
    // inserting test enquiries, alerting staff or sending mail.
    $last=is_file($status)?json_decode(file_get_contents($status),true):null;
    $stamp=(int)($last['verified']??0);
    if ($stamp<time()-3600) {
        require_once __DIR__.'/../public_html/_app/validation.php';
        validate_request(['name'=>'Validation','email'=>'sample@example.test','phone'=>'+201000000000',
          'service'=>'Branding','audience'=>'Individual','purpose'=>'Project enquiry','message'=>'']);
        $phase='connect';
        if ((studioSend($cfg,['check'=>true])['ready']??false)!==true) throw new RuntimeException('health');
        $stamp=time();
    }
    $phase='sync';
    $result=studioSync($source,$cfg,__DIR__.'/workspace-offset.json','studioSend');
    $total=(int)($last['processed']??0)+$result['sent'];
    studioWrite($status,['ok'=>true,'run'=>gmdate('c'),'verified'=>$stamp,'processed'=>$total]+$result);
    echo "Kira Workspace OK. Processed ".$result['sent'].".\n";
} catch (Throwable $e) {
    $err=preg_match('/^rpc-[0-9]+$/D',$e->getMessage())?$e->getMessage():get_class($e);
    studioWrite($status,['ok'=>false,'run'=>gmdate('c'),'stage'=>$phase,'error'=>$err,'processed'=>(int)($last['processed']??0)]);
    echo "Kira Workspace will retry ($phase, $err).\n";
    exit(1);
}
