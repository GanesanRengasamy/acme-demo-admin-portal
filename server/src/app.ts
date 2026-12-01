import cors from 'cors';
import express from 'express';
import { orders } from './orders.js';
import { refundOrders } from './refunds.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/orders', (_req, res) => {
    res.json(orders);
  });

  app.post('/orders/refunds', (req, res) => {
    const result = refundOrders({
      ids: req.body?.orderIds,
      key: req.header('Idempotency-Key'),
      agentId: req.header('X-Agent-Id'),
    });
    res.status(result.status).json(result.body);
  });

  app.get('/orders/:id', (req, res) => {
    const order = orders.find((o) => String(o.id) === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    res.json(order);
  });

  return app;
}
