import {Languages} from 'lucide-react';
import {useLanguage,switchLanguage} from '@/lib/locale';
export function Language(){
 const en=useLanguage();
 return <button type="button" className="k-lang" onClick={switchLanguage} dir="ltr" aria-label={en?'العربية':'English'} title={en?'العربية':'English'}><Languages size={16}/>{en?'عربي':'EN'}</button>
}
