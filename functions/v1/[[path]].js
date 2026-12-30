/** O endereço público entrega as páginas; os pedidos vão para a mesma central, com os mesmos dados e as mesmas regras. */
export const onRequest = ({ env, request }) => env.NEXUS.fetch(request);
