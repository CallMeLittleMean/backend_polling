const express = require('express');
const router = express.Router();
const pollController = require('../controllers/pollController');
const authMiddleware = require('../middleware/authMiddleware');

// Public routes
router.get('/', pollController.getAllPolls);
router.get('/:id', pollController.getPoll);

// Protected routes
router.post('/', authMiddleware, pollController.createPoll);
router.post('/:id/vote', authMiddleware, pollController.voteOnPoll);
router.post('/:id/like', authMiddleware, pollController.toggleLike);
router.get('/user/liked', authMiddleware, pollController.getLikedPolls);
router.get('/user/created', authMiddleware, pollController.getCreatedPolls);
router.delete('/:id', authMiddleware, pollController.deletePoll);

module.exports = router;
