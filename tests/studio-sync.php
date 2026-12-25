<?php
declare(strict_types=1);
require __DIR__.'/../hostinger/sync-studio.php';
$db=new PDO('sqlite::memory:');
$db->exec('CREATE TABLE collaboration_requests(id text, created_at integer, name text, email text, phone text, audience text, purpose text, service text, message text)');
foreach ([['initial',100],['z',301],['a',301],['b',400]] as $row)
  $db->prepare('INSERT INTO collaboration_requests(id,created_at) VALUES (?,?)')->execute($row);
$state=tempnam(sys_get_temp_dir(),'kira-sync');
$cfg=['start'=>300];
studioWrite($state,['at'=>300,'key'=>'']);
$seen=[];
$send=function($cfg,$item)use(&$seen){
 $seen[]=$item['id'];
 if(count($seen)===2)throw new RuntimeException('offline');
 return ['accepted'=>true];
};
try{
 try{studioSync($db,$cfg,$state,$send);}catch(RuntimeException $e){if($e->getMessage()!=='offline')throw $e;}
 if(studioSync($db,$cfg,$state,$send)['sent']!==2||$seen!==['a','z','z','b']||studioSync($db,$cfg,$state,$send)['sent']!==0)
   throw new RuntimeException('Failed to retry rows safely');
 echo "PASS: form queue skips old submissions, retries failed rows in order and checkpoints confirmations.\n";
}finally{unlink($state);}
