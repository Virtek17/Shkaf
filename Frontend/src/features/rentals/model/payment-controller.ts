import type { PaymentApi, PaymentStorage, PaymentIntent, TestPayment } from '../api/payment-api';
export interface PaymentView { loaded: boolean; busy: boolean; intent: PaymentIntent | null; attempt: TestPayment | null; error: string; }
export class PaymentController {
  private state: PaymentView={loaded:false,busy:false,intent:null,attempt:null,error:''};
  private listeners=new Set<()=>void>(); private disposed=false;
  constructor(private readonly rentalId:string,private readonly api:PaymentApi,private readonly storage:PaymentStorage,private readonly key:()=>string,private readonly isCurrent:()=>boolean=()=>true,private readonly describeError:(error:unknown)=>string=()=> 'Не удалось проверить попытку. Повторите проверку сохранённого запроса.'){}
  getSnapshot=()=>this.state;
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private valid(){return !this.disposed&&this.isCurrent();}
  private publish(value:Partial<PaymentView>){if(!this.valid())return;this.state={...this.state,...value};this.listeners.forEach(f=>f());}
  private async run(work:()=>Promise<void>){
    if(!this.valid()||this.state.busy)return;this.publish({busy:true,error:''});
    try{await work();}catch(e){this.publish({error:this.describeError(e)});}finally{this.publish({busy:false});}
  }
  private async recover(intent:PaymentIntent){
    if(!this.valid())return;
    const attempt=intent.attemptId?await this.api.read(this.rentalId,intent.attemptId):await this.api.start(this.rentalId,intent.key);
    // Persist identity before exposing a successful start; if the write fails, the old saved key still replays safely.
    const next={...intent,attemptId:attempt.attemptId};if(!intent.attemptId)await this.storage.write(next);
    this.publish({loaded:true,intent:next,attempt});
  }
  load=()=>this.run(async()=>{const intent=await this.storage.read();if(!this.valid())return;this.publish({loaded:true,intent,attempt:this.state.intent?.key===intent?.key?this.state.attempt:null});if(intent)await this.recover(intent);});
  start=()=>this.run(async()=>{
    if(!this.state.loaded) return;
    if(this.state.intent){await this.recover(this.state.intent);return;}
    const intent={rentalId:this.rentalId,key:this.key()};await this.storage.write(intent);if(!this.valid())return;
    this.publish({intent});await this.recover(intent);
  });
  retryRejected=()=>{
    if(this.state.error)return Promise.resolve();
    return this.run(async()=>{
    const attempt=this.state.attempt;
    if(!attempt||attempt.status!=='rejected'||attempt.applicationState!=='applied'||attempt.needsReview)return;
    const intent={rentalId:this.rentalId,key:this.key()};await this.storage.write(intent);if(!this.valid())return;
    this.publish({intent,attempt:null});await this.recover(intent);
    });
  };
  dispose(){this.disposed=true;this.listeners.clear();}
}
