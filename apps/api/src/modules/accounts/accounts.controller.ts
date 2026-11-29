import type { Request, Response, NextFunction } from 'express';
import { accountsService } from './accounts.service.js';
import {
  LedgerQuerySchema,
  WalletQuerySchema,
  CashBookQuerySchema,
  CollectionVsBilledQuerySchema,
} from './accounts.schema.js';

export class AccountsController {
  async getLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = LedgerQuerySchema.parse(req.query);
      const result = await accountsService.getLedgerStatement(filters);
      res.json({ success: true, data: result.entries, meta: { total: result.total, page: result.page, limit: result.limit, totalPages: result.totalPages }, summary: { totalDebitMinor: result.totalDebitMinor, totalCreditMinor: result.totalCreditMinor } });
    } catch (err) {
      next(err);
    }
  }

  async getWallet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = WalletQuerySchema.parse(req.query);
      const result = await accountsService.getWalletStatement(filters);
      res.json({ success: true, data: result.transactions, meta: { total: result.total, page: result.page, limit: result.limit, totalPages: result.totalPages }, summary: { totalInMinor: result.totalInMinor, totalOutMinor: result.totalOutMinor } });
    } catch (err) {
      next(err);
    }
  }

  async getCashBook(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = CashBookQuerySchema.parse(req.query);
      const result = await accountsService.getCashBook(filters);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  async getCollectionVsBilled(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = CollectionVsBilledQuerySchema.parse(req.query);
      const result = await accountsService.getCollectionVsBilled(query.year, query.month);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}

export const accountsController = new AccountsController();

