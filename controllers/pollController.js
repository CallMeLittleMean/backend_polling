const Poll = require('../models/Poll');
const User = require('../models/User');

// @desc    Get all polls
// @route   GET /api/polls
// @access  Public
exports.getAllPolls = async (req, res) => {
  try {
    const { page = 1, limit = 10, category, sort = '-createdAt' } = req.query;
    
    const query = { isPublic: true, isActive: true };
    
    if (category && category !== 'all') {
      query.category = category;
    }

    const polls = await Poll.find(query)
      .populate('creator', 'username')
      .sort(sort)
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .exec();

    const count = await Poll.countDocuments(query);

    res.json({
      polls,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
      total: count
    });
  } catch (error) {
    console.error('Get polls error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get single poll
// @route   GET /api/polls/:id
// @access  Public
exports.getPoll = async (req, res) => {
  try {
    const poll = await Poll.findById(req.params.id)
      .populate('creator', 'username email');

    if (!poll) {
      return res.status(404).json({ message: 'Poll not found' });
    }

    res.json({ poll });
  } catch (error) {
    console.error('Get poll error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Create new poll
// @route   POST /api/polls
// @access  Private
exports.createPoll = async (req, res) => {
  try {
    const { title, description, options, category, expiresAt, allowMultipleVotes } = req.body;

    // Validation
    if (!title || !options || options.length < 2) {
      return res.status(400).json({ 
        message: 'Please provide title and at least 2 options' 
      });
    }

    // Create poll
    const poll = new Poll({
      title,
      description,
      options: options.map(opt => ({ text: opt, votes: 0, voters: [] })),
      creator: req.user._id,
      category,
      expiresAt,
      allowMultipleVotes: allowMultipleVotes || false
    });

    await poll.save();

    // Add poll to user's created polls
    await User.findByIdAndUpdate(req.user._id, {
      $push: { createdPolls: poll._id }
    });

    const populatedPoll = await Poll.findById(poll._id)
      .populate('creator', 'username');

    // Emit new poll event via Socket.io
    const io = req.app.get('io');
    io.emit('newPoll', populatedPoll);

    res.status(201).json({
      message: 'Poll created successfully',
      poll: populatedPoll
    });
  } catch (error) {
    console.error('Create poll error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Vote on a poll
// @route   POST /api/polls/:id/vote
// @access  Public
exports.voteOnPoll = async (req, res) => {
  try {
    const { optionIndex } = req.body;
    const pollId = req.params.id;
    const userId = req.user?._id;

    const poll = await Poll.findById(pollId);

    if (!poll) {
      return res.status(404).json({ message: 'Poll not found' });
    }

    if (!poll.isActive || poll.isExpired()) {
      return res.status(400).json({ message: 'Poll is not active or has expired' });
    }

    if (optionIndex < 0 || optionIndex >= poll.options.length) {
      return res.status(400).json({ message: 'Invalid option' });
    }

    // Check if user already voted
    if (userId && !poll.allowMultipleVotes) {
      const hasVoted = poll.options.some(opt => 
        opt.voters.some(voter => voter.toString() === userId.toString())
      );

      if (hasVoted) {
        return res.status(400).json({ message: 'You have already voted on this poll' });
      }
    }

    // Add vote
    poll.options[optionIndex].votes += 1;
    if (userId) {
      poll.options[optionIndex].voters.push(userId);
    }
    poll.totalVotes += 1;

    await poll.save();

    // Update user's voted polls
    if (userId) {
      await User.findByIdAndUpdate(userId, {
        $push: {
          votedPolls: {
            pollId: poll._id,
            optionIndex,
            votedAt: new Date()
          }
        }
      });
    }

    const updatedPoll = await Poll.findById(pollId).populate('creator', 'username');

    // Emit vote update via Socket.io
    const io = req.app.get('io');
    io.emit('voteUpdate', {
      pollId: poll._id,
      poll: updatedPoll
    });

    res.json({
      message: 'Vote recorded successfully',
      poll: updatedPoll
    });
  } catch (error) {
    console.error('Vote error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Like/Unlike a poll
// @route   POST /api/polls/:id/like
// @access  Private
exports.toggleLike = async (req, res) => {
  try {
    const poll = await Poll.findById(req.params.id);

    if (!poll) {
      return res.status(404).json({ message: 'Poll not found' });
    }

    const userId = req.user._id;
    const hasLiked = poll.likes.includes(userId);

    if (hasLiked) {
      // Unlike
      poll.likes = poll.likes.filter(id => id.toString() !== userId.toString());
      poll.likesCount = Math.max(0, poll.likesCount - 1);
      
      await User.findByIdAndUpdate(userId, {
        $pull: { likedPolls: poll._id }
      });
    } else {
      // Like
      poll.likes.push(userId);
      poll.likesCount += 1;
      
      await User.findByIdAndUpdate(userId, {
        $push: { likedPolls: poll._id }
      });
    }

    await poll.save();

    res.json({
      message: hasLiked ? 'Poll unliked' : 'Poll liked',
      liked: !hasLiked,
      likesCount: poll.likesCount
    });
  } catch (error) {
    console.error('Like error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get user's liked polls
// @route   GET /api/polls/user/liked
// @access  Private
exports.getLikedPolls = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .populate({
        path: 'likedPolls',
        populate: { path: 'creator', select: 'username' }
      });

    res.json({ polls: user.likedPolls });
  } catch (error) {
    console.error('Get liked polls error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get user's created polls
// @route   GET /api/polls/user/created
// @access  Private
exports.getCreatedPolls = async (req, res) => {
  try {
    const polls = await Poll.find({ creator: req.user._id })
      .populate('creator', 'username')
      .sort('-createdAt');

    res.json({ polls });
  } catch (error) {
    console.error('Get created polls error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Delete poll
// @route   DELETE /api/polls/:id
// @access  Private
exports.deletePoll = async (req, res) => {
  try {
    const poll = await Poll.findById(req.params.id);

    if (!poll) {
      return res.status(404).json({ message: 'Poll not found' });
    }

    // Check if user is the creator
    if (poll.creator.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this poll' });
    }

    await poll.deleteOne();

    // Remove from user's created polls
    await User.findByIdAndUpdate(req.user._id, {
      $pull: { createdPolls: poll._id }
    });

    res.json({ message: 'Poll deleted successfully' });
  } catch (error) {
    console.error('Delete poll error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
