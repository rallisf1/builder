import { rollup } from '@rollup/browser'
import register from 'promise-worker/register.js'
import { compileBlocks } from '../compile.js'

register((request) => compileBlocks(request, { rollup }))
