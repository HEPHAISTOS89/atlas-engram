import { challenge } from '../engine/review.ts'
import type { Brief } from '../engine/review.ts'
self.onmessage = ({ data }: { data: Brief }) => postMessage(challenge(data))
