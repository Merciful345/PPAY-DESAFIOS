// Solo agregados de las listas y métricas globales. No se consultan los bloques de IDs.
async function summary(db){
 const {rows}=await db.query(`
   select coalesce(d.datos->>'period',left(d.datos->>'start',7)) as mes,
          d.datos->>'code' as codigo,coalesce(l.cantidad,0) as cantidad
   from desafios_ppay.desafios d
   left join desafios_ppay.lanzamientos l on l.desafio=d.clave
   order by mes,codigo`)
 const {rows:[stats]}=await db.query(`
   select case when is_called then last_value else 0 end as consultas,
          pg_total_relation_size('desafios_ppay.bloques') as bytes,
          pg_database_size(current_database()) as base,
          now() as corte from desafios_ppay.consultas`)
 return {...stats,rows}
}
module.exports={summary}
