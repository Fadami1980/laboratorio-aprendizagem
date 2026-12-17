// Um documento pode ter vários consumidores do núcleo. A posse nunca é
// inferida do diário compartilhado nem copiada por duplicação de aba.
const held=new Map();
export function tabSessions(database) {
  const key=id=>'sgpa/'+database+'/'+id;
  const owns=id=>held.has(key(id));
  function release(id) {
    const name=key(id);
    held.get(name)?.();
    held.delete(name);
  }
  function acquire(id) {
    const name=key(id);
    if (owns(id)) return Promise.resolve(true);
    if (!navigator.locks) throw Error('Reserva indisponível neste navegador');
    return new Promise((resolve,reject)=>{
      navigator.locks.request(name,{ifAvailable:true},lock=>{
        if (!lock) {resolve(false);return;}
        return new Promise(done=>{
          held.set(name,done);
          resolve(true);
        });
      }).catch(reject);
    });
  }
  async function reserve(id,operation) {
    const prior=owns(id);
    if (!await acquire(id)) throw Error('Já existe sessão ativa em outra aba');
    try {return await operation();}
    catch(error) {
      if (!prior) release(id);
      throw error;
    }
  }
  return {owns,release,acquire,reserve};
}
