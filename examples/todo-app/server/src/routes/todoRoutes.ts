import { Router } from 'express';
import type { CreateTodoInput, UpdateTodoInput } from '@todo/shared';
import { requireAuth } from '../middleware/requireAuth';
import { createTodo, deleteTodo, listTodos, setTodoDone } from '../services/todoService';
import type { Store } from '../store/memoryStore';

export function todoRoutes(store: Store): Router {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/', (_req, res) => {
    res.json(listTodos(store, res.locals.userId));
  });

  router.post('/', (req, res) => {
    const { title } = (req.body ?? {}) as Partial<CreateTodoInput>;
    if (typeof title !== 'string' || title.trim() === '') {
      res.status(400).json({ error: 'title is required' });
      return;
    }
    res.status(201).json(createTodo(store, res.locals.userId, title.trim()));
  });

  router.patch('/:id', (req, res) => {
    const { done } = (req.body ?? {}) as Partial<UpdateTodoInput>;
    if (typeof done !== 'boolean') {
      res.status(400).json({ error: 'done must be true or false' });
      return;
    }
    const todo = setTodoDone(store, res.locals.userId, req.params.id, done);
    if (!todo) {
      res.status(404).json({ error: 'Todo not found' });
      return;
    }
    res.json(todo);
  });

  router.delete('/:id', (req, res) => {
    if (!deleteTodo(store, res.locals.userId, req.params.id)) {
      res.status(404).json({ error: 'Todo not found' });
      return;
    }
    res.status(204).end();
  });

  return router;
}
