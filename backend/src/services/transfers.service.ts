import pool, { getClient } from '../db/pool';
import { HttpError } from '../utils/errors';
import { toNum } from '../utils/dates';

export interface TransferRequest {
    origin_kind: 'savings' | 'account';
    origin_account_id?: number;
    destination_kind: 'savings' | 'account';
    destination_account_id?: number;
    amount: number;
    note?: string;
}

export class TransfersService {
    /**
     * Traspaso genérico: entre cuentas, hacia ahorros o desde ahorros.
     * Ajusta saldos/ahorros y deja registro trazable en account_transfers.
     */
    static async create(userId: number, data: TransferRequest) {
        const amount = toNum(data.amount);
        if (amount <= 0) throw new HttpError(400, 'El monto del traspaso debe ser mayor a 0');
        if (!['savings', 'account'].includes(data.origin_kind) || !['savings', 'account'].includes(data.destination_kind)) {
            throw new HttpError(400, 'Origen o destino inválido');
        }
        if (data.origin_kind === 'savings' && data.destination_kind === 'savings') {
            throw new HttpError(400, 'El origen y el destino no pueden ser ambos ahorros');
        }

        const client = await getClient();
        try {
            await client.query('BEGIN');
            let originName = 'Ahorros';
            let destinationName = 'Ahorros';

            if (data.origin_kind === 'savings') {
                const { rows } = await client.query(
                    'SELECT total_amount FROM user_savings WHERE user_id = $1 FOR UPDATE',
                    [userId]
                );
                if (!rows[0]) throw new HttpError(400, 'No tienes saldo de ahorros');
                if (toNum(rows[0].total_amount) < amount) {
                    throw new HttpError(400, `Tus ahorros (${rows[0].total_amount}) no alcanzan para traspasar ${amount}`);
                }
                await client.query(
                    'UPDATE user_savings SET total_amount = total_amount - $1::numeric, updated_at = NOW() WHERE user_id = $2',
                    [amount, userId]
                );
            } else {
                const originId = Number(data.origin_account_id);
                const { rows } = await client.query(
                    "SELECT id, name FROM accounts WHERE id = $1 AND user_id = $2 AND type IN ('efectivo','debito') FOR UPDATE",
                    [originId, userId]
                );
                if (!rows[0]) throw new HttpError(400, 'El origen debe ser efectivo o débito');
                originName = rows[0].name;
                await client.query('UPDATE accounts SET balance = balance - $1::numeric WHERE id = $2', [amount, originId]);
            }

            if (data.destination_kind === 'savings') {
                await client.query(
                    `INSERT INTO user_savings (user_id, total_amount, currency)
                     VALUES ($1, $2::numeric, 'USD')
                     ON CONFLICT (user_id) DO UPDATE
                     SET total_amount = user_savings.total_amount + $2::numeric, updated_at = NOW()`,
                    [userId, amount]
                );
            } else {
                const destId = Number(data.destination_account_id);
                const { rows } = await client.query(
                    "SELECT name FROM accounts WHERE id = $1 AND user_id = $2 AND type IN ('efectivo','debito')",
                    [destId, userId]
                );
                if (!rows[0]) throw new HttpError(400, 'El destino solo puede ser efectivo o débito');
                destinationName = rows[0].name;
                await client.query('UPDATE accounts SET balance = balance + $1::numeric WHERE id = $2', [amount, destId]);
            }

            const note = data.note
                ? `${data.note} (${originName} → ${destinationName})`
                : `${originName} → ${destinationName}`;

            const { rows: transferRows } = await client.query(
                `INSERT INTO account_transfers (user_id, from_account_id, to_account_id, amount, note)
                 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
                [
                    userId,
                    data.origin_kind === 'account' ? Number(data.origin_account_id) : null,
                    data.destination_kind === 'account' ? Number(data.destination_account_id) : null,
                    amount,
                    note,
                ]
            );

            await client.query('COMMIT');
            return { transfer: transferRows[0], amount, origin_name: originName, destination_name: destinationName };
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }
}
