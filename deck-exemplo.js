'use strict';
// Baralho de exemplo criado automaticamente na primeira visita.
// Para mudar o conteúdo, edita esta lista (cada cartão tem frente e verso).
const SAMPLE_DECK = {
  name: 'SQL Server — conceitos essenciais',
  cards: [
    { front: 'Diferença entre INNER JOIN e LEFT JOIN?',
      back: 'INNER JOIN devolve só as linhas com correspondência nas duas tabelas.\nLEFT JOIN devolve todas as linhas da tabela da esquerda, com NULL onde não há correspondência.' },
    { front: 'Diferença entre WHERE e HAVING?',
      back: 'WHERE filtra linhas antes do GROUP BY.\nHAVING filtra grupos depois da agregação.' },
    { front: 'Ordem lógica de execução de um SELECT?',
      back: 'FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY' },
    { front: 'O que garante uma transação ACID?',
      back: 'Atomicidade, Consistência, Isolamento e Durabilidade.' },
    { front: 'Índice clustered vs. non-clustered?',
      back: 'Clustered: define a ordem física dos dados (só um por tabela).\nNon-clustered: estrutura à parte com ponteiros para as linhas (vários por tabela).' },
    { front: 'Para que serve TRY...CATCH em T-SQL?',
      back: 'Apanhar erros em runtime e tratá-los, normalmente com ROLLBACK da transação e THROW para propagar o erro.' },
    { front: 'Diferença entre DELETE e TRUNCATE?',
      back: 'DELETE remove linha a linha, aceita WHERE e dispara triggers.\nTRUNCATE esvazia a tabela inteira, é mais rápido, não aceita WHERE e reinicia o IDENTITY.' },
    { front: 'O que é uma CTE?',
      back: 'Common Table Expression: resultado temporário com nome, definido com WITH, válido só na instrução seguinte. Permite consultas recursivas.' },
    { front: 'ROW_NUMBER() vs. RANK() vs. DENSE_RANK()?',
      back: 'Empate em 2.º lugar:\nROW_NUMBER: 1, 2, 3, 4\nRANK: 1, 2, 2, 4\nDENSE_RANK: 1, 2, 2, 3' },
    { front: 'Porque usar parâmetros em vez de concatenar SQL?',
      back: 'Evita SQL injection e permite reutilizar planos de execução.' },
  ],
};
