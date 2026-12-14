import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaTestPayments } from './prisma-test-payments.js';
export class PaymentWorker {
  private readonly owner=randomUUID(); private readonly logger=new Logger(PaymentWorker.name);
  private timer?:ReturnType<typeof setTimeout>; private active?:Promise<void>; private stopped=true;
  constructor(private readonly store:PrismaTestPayments,private readonly enabled:boolean){}
  start(){if(!this.enabled||!this.stopped||this.active)return;this.stopped=false;this.schedule(0);}
  private schedule(delay:number){if(this.stopped)return;this.timer=setTimeout(()=>{this.active=this.tick().catch(()=>{this.logger.error('PAYMENT_QUEUE_UNAVAILABLE');}).finally(()=>{this.active=undefined;this.schedule(1000);});},delay);}
  private async tick(){for(let n=0;n<10&&!this.stopped;n++){const lease=await this.store.claim(this.owner);if(!lease)return;try{await this.store.dispatch(lease);}catch{this.logger.error('PAYMENT_DISPATCH_FAILED');await this.store.complete(lease,true);}}}
  async stop(){this.stopped=true;if(this.timer)clearTimeout(this.timer);await this.active;}
}
