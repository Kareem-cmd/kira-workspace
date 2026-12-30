import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath,URL} from 'node:url';
export default defineConfig({base:process.env.VITE_BASE_PATH||'/kira-workspace/',plugins:[react()],resolve:{alias:{'@':fileURLToPath(new URL('.',import.meta.url))}},server:{host:'127.0.0.1',port:5174},build:{
  outDir:'dist',sourcemap:false,
  // Give the data client a stable cache boundary independent of workspace layout changes.
  rolldownOptions:{output:{codeSplitting:{groups:[{name:'supabase',test:/[\\/]node_modules[\\/]@supabase[\\/]/}]}}}
}});
