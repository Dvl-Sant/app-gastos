-- ============================================
-- Migration 010: backfill de deducción faltante (one-shot)
-- Los únicos pagados en efectivo/débito creados antes del fix no
-- descontaron el saldo. Deduce lo faltante (monto de la mensualidad
-- pagada menos lo ya cubierto por pagos explícitos desde otras cuentas)
-- y deja registro de ajuste en payments.
-- Se aplica UNA sola vez (el runner marca este archivo como aplicado).
-- ============================================

CREATE TEMP TABLE _backfill AS
WITH target AS (
    SELECT e.id, e.user_id, e.account_id,
           COALESCE(SUM(d.paid_amount), 0) AS due_paid
    FROM expenses e
    JOIN accounts a ON a.id = e.account_id AND a.type IN ('efectivo','debito')
    LEFT JOIN dues d ON d.expense_id = e.id AND d.is_paid = true
    WHERE e.expense_type = 'unico'
      AND e.is_paid = true
      AND e.created_at < '2026-11-29 00:00+00'  -- antes del fix (deploy 8301825)
    GROUP BY e.id, e.user_id, e.account_id
),
covered AS (
    SELECT d.expense_id,
           COALESCE(SUM(p.amount), 0) AS explicit_paid
    FROM expenses e
    JOIN dues d ON d.expense_id = e.id
    JOIN payments p ON p.due_id = d.id
    WHERE e.expense_type = 'unico'
      AND e.is_paid = true
      AND e.created_at < '2026-11-29 00:00+00'
      AND p.source_account_id IS NOT NULL
      AND p.source_account_id <> e.account_id
    GROUP BY d.expense_id
),
per_expense AS (
    SELECT t.user_id, t.account_id,
           GREATEST(t.due_paid - COALESCE(c.explicit_paid, 0), 0) AS missing
    FROM target t
    LEFT JOIN covered c ON c.expense_id = t.id
)
SELECT user_id, account_id, SUM(missing) AS missing
FROM per_expense
GROUP BY user_id, account_id
HAVING SUM(missing) > 0;

UPDATE accounts a
SET balance = a.balance - b.missing
FROM _backfill b
WHERE a.id = b.account_id;

INSERT INTO payments (user_id, account_id, amount, note)
SELECT user_id, account_id, missing, 'Ajuste retroactivo: deducción faltante de gastos únicos'
FROM _backfill;

DROP TABLE _backfill;
