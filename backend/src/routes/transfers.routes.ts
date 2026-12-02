import { Router } from 'express';
import { TransfersController } from '../controllers/transfers.controller';
import { validateBody } from '../middleware/validation.middleware';

const router = Router();

router.post(
    '/',
    validateBody(
        ['origin_kind', 'origin_account_id', 'destination_kind', 'destination_account_id', 'amount', 'note'],
        ['origin_kind', 'destination_kind', 'amount']
    ),
    TransfersController.create
);

export default router;
