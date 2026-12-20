const OrderingWidget = (() => {
    function defaultOrder(count) {
        return Array.from({length: count}, (_, i) => i);
    }

    function normalizeOrder(order, count) {
        const fallback = defaultOrder(count);
        if (!Array.isArray(order) || order.length !== count) return fallback;
        const seen = new Set();
        for (const item of order) {
            if (!Number.isInteger(item) || item < 0 || item >= count || seen.has(item)) return fallback;
            seen.add(item);
        }
        return order.slice();
    }

    function moveItem(order, from, to) {
        const next = Array.isArray(order) ? order.slice() : [];
        if (!Number.isInteger(from) || !Number.isInteger(to) ||
            from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
    }

    function isCorrectOrder(order, correctOrder) {
        return Array.isArray(order) && Array.isArray(correctOrder) &&
            order.length === correctOrder.length && order.every((value, index) => value === correctOrder[index]);
    }

    function create(container, config) {
        if (!container) throw new Error('OrderingWidget: container is required');
        config = config || {};
        const options = Array.isArray(config.options) ? config.options.slice() : [];
        const count = options.length;
        let order = normalizeOrder(config.order, count);
        let locked = !!config.locked;
        let resultShown = false;
        let destroyed = false;
        let drag = null;
        const slotElements = new Map();
        const chipElements = new Map();

        container.innerHTML = '';
        container.classList.remove('hidden');
        const list = document.createElement('ol');
        list.className = 'order-pyramid';
        list.setAttribute('aria-label', 'Этапы в порядке выполнения');
        const feedback = document.createElement('div');
        feedback.className = 'order-feedback';
        feedback.id = (config.idPrefix || 'order') + '-feedback';
        const status = document.createElement('div');
        status.className = 'order-status sr-only';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        container.append(list, feedback, status);

        const gripSvg = '<svg viewBox="0 0 12 18" aria-hidden="true"><circle cx="3" cy="3" r="1.4"/><circle cx="9" cy="3" r="1.4"/><circle cx="3" cy="9" r="1.4"/><circle cx="9" cy="9" r="1.4"/><circle cx="3" cy="15" r="1.4"/><circle cx="9" cy="15" r="1.4"/></svg>';

        function labelFor(optionIndex, position) {
            return `${options[optionIndex]}. Позиция ${position} из ${count}. Перетащите или используйте стрелки вверх и вниз.`;
        }

        function announce(text) {
            status.textContent = resultShown ? '' : text;
        }

        function cancelDrag(restore) {
            if (!drag) return;
            const current = drag;
            drag = null;
            if (current.frame) cancelAnimationFrame(current.frame);
            for (const [type, listener] of current.listeners) {
                window.removeEventListener(type, listener);
            }
            try {
                if (current.chip.hasPointerCapture && current.chip.hasPointerCapture(current.pointerId)) {
                    current.chip.releasePointerCapture(current.pointerId);
                }
            } catch (error) {}
            if (current.ghost) current.ghost.remove();
            current.chip.classList.remove('is-dragging');
            list.classList.remove('is-sorting');
            list.querySelectorAll('.order-slot').forEach(slot => slot.classList.remove('is-dragging-slot', 'is-drop-target'));
            if (restore && current.started && current.changed && !destroyed) {
                order = current.originOrder.slice();
                renderList();
            }
        }

        function renderList(focusOption) {
            if (destroyed) return;
            list.innerHTML = '';
            slotElements.clear();
            chipElements.clear();
            order.forEach((optionIndex, position) => {
                const slot = document.createElement('li');
                slot.className = 'order-slot';
                slot.dataset.rank = String(position + 1);

                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'order-chip';
                chip.dataset.option = String(optionIndex);
                chip.draggable = false;
                chip.disabled = locked;
                chip.setAttribute('aria-label', labelFor(optionIndex, position + 1));

                const rank = document.createElement('span');
                rank.className = 'order-rank';
                rank.setAttribute('aria-hidden', 'true');
                rank.textContent = String(position + 1);

                const text = document.createElement('span');
                text.className = 'order-text';
                text.textContent = options[optionIndex];

                const grip = document.createElement('span');
                grip.className = 'order-grip';
                grip.setAttribute('aria-hidden', 'true');
                grip.innerHTML = gripSvg;

                chip.append(rank, text, grip);
                if (!locked) {
                    chip.addEventListener('pointerdown', event => beginDrag(event, optionIndex, chip));
                    chip.addEventListener('keydown', event => onKeyDown(event, optionIndex));
                }
                slot.append(chip);
                list.append(slot);
                slotElements.set(optionIndex, slot);
                chipElements.set(optionIndex, chip);
            });

            if (focusOption !== undefined && focusOption !== null) {
                const target = list.querySelector(`.order-chip[data-option="${focusOption}"]`);
                if (target) target.focus({preventScroll: true});
            }
        }

        function nearestSlot(clientY) {
            const slots = [...list.querySelectorAll('.order-slot')];
            let best = 0;
            let bestDistance = Infinity;
            slots.forEach((slot, index) => {
                const rect = slot.getBoundingClientRect();
                const distance = Math.abs(clientY - (rect.top + rect.height / 2));
                if (distance < bestDistance) {
                    best = index;
                    bestDistance = distance;
                }
            });
            return best;
        }

        function paintPreview(preview) {
            preview.forEach((optionIndex, position) => {
                const slot = slotElements.get(optionIndex);
                if (!slot) return;
                slot.dataset.rank = String(position + 1);
                const rank = slot.querySelector('.order-rank');
                if (rank) rank.textContent = String(position + 1);
                const chip = slot.querySelector('.order-chip');
                if (chip) chip.setAttribute('aria-label', labelFor(optionIndex, position + 1));
                list.appendChild(slot);
            });
        }

        function sameOrder(a, b) {
            return a.length === b.length && a.every((value, index) => value === b[index]);
        }

        function updateDropTarget(clientY) {
            if (!drag || !drag.started) return;
            const target = nearestSlot(clientY);
            const preview = moveItem(drag.originOrder, drag.from, target);
            drag.target = target;
            if (sameOrder(preview, drag.previewOrder)) return;
            drag.previewOrder = preview;
            drag.changed = !sameOrder(preview, drag.originOrder);
            paintPreview(preview);
        }

        function autoScrollTick() {
            if (!drag || !drag.started) return;
            const edge = 48;
            const speed = 12;
            let delta = 0;
            if (drag.lastY < edge) {
                delta = -speed * Math.max(0.25, (edge - drag.lastY) / edge);
            } else if (drag.lastY > window.innerHeight - edge) {
                delta = speed * Math.max(0.25, (drag.lastY - (window.innerHeight - edge)) / edge);
            }
            if (delta) {
                window.scrollBy(0, delta);
                updateDropTarget(drag.lastY);
            }
            if (drag && drag.started) drag.frame = requestAnimationFrame(autoScrollTick);
        }

        function moveGhost(clientX, clientY) {
            if (!drag || !drag.ghost) return;
            drag.ghost.style.left = `${clientX - drag.offsetX}px`;
            drag.ghost.style.top = `${clientY - drag.offsetY}px`;
        }

        function startDrag(event) {
            if (!drag || drag.started) return;
            drag.started = true;
            drag.chip.classList.add('is-dragging');
            list.classList.add('is-sorting');
            const draggedSlot = slotElements.get(drag.optionIndex);
            if (draggedSlot) draggedSlot.classList.add('is-dragging-slot');
            const rect = drag.chip.getBoundingClientRect();
            drag.width = rect.width;
            drag.height = rect.height;
            const ghost = drag.chip.cloneNode(true);
            ghost.classList.remove('is-dragging');
            ghost.classList.add('order-chip-ghost');
            ghost.removeAttribute('data-option');
            ghost.removeAttribute('aria-label');
            ghost.removeAttribute('id');
            ghost.tabIndex = -1;
            ghost.setAttribute('aria-hidden', 'true');
            ghost.style.width = `${drag.width}px`;
            ghost.style.height = `${drag.height}px`;
            ghost.style.left = `${event.clientX - drag.offsetX}px`;
            ghost.style.top = `${event.clientY - drag.offsetY}px`;
            document.body.appendChild(ghost);
            drag.ghost = ghost;
            updateDropTarget(event.clientY);
            drag.frame = requestAnimationFrame(autoScrollTick);
        }

        function onDragMove(event) {
            if (!drag || event.pointerId !== drag.pointerId) return;
            drag.lastX = event.clientX;
            drag.lastY = event.clientY;
            if (!drag.started) {
                if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
                startDrag(event);
            }
            moveGhost(event.clientX, event.clientY);
            updateDropTarget(event.clientY);
        }

        function finishDrag(event) {
            if (!drag || event.pointerId !== drag.pointerId) return;
            const current = drag;
            cancelDrag(false);
            if (!current.started || !current.changed) return;
            order = current.previewOrder.slice();
            renderList(current.optionIndex);
            announce(`«${options[current.optionIndex]}» — позиция ${order.indexOf(current.optionIndex) + 1} из ${count}`);
        }

        function beginDrag(event, optionIndex, chip) {
            if (destroyed || locked || drag) return;
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (event.isPrimary === false) return;
            const from = order.indexOf(optionIndex);
            if (from < 0) return;
            const rect = chip.getBoundingClientRect();
            const current = {
                pointerId: event.pointerId,
                chip,
                optionIndex,
                from,
                originOrder: order.slice(),
                previewOrder: order.slice(),
                changed: false,
                startX: event.clientX,
                startY: event.clientY,
                lastX: event.clientX,
                lastY: event.clientY,
                offsetX: event.clientX - rect.left,
                offsetY: event.clientY - rect.top,
                width: rect.width,
                height: rect.height,
                target: from,
                started: false,
                ghost: null,
                frame: 0,
                listeners: []
            };
            const move = e => onDragMove(e);
            const up = e => finishDrag(e);
            const cancel = e => {
                if (drag && e.pointerId === drag.pointerId) cancelDrag(true);
            };
            const blur = () => cancelDrag(true);
            current.listeners = [['pointermove', move], ['pointerup', up], ['pointercancel', cancel], ['blur', blur]];
            for (const [type, listener] of current.listeners) window.addEventListener(type, listener);
            drag = current;
            try {
                chip.setPointerCapture(event.pointerId);
            } catch (error) {}
        }

        function onKeyDown(event, optionIndex) {
            if (locked || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
            event.preventDefault();
            const from = order.indexOf(optionIndex);
            const to = from + (event.key === 'ArrowUp' ? -1 : 1);
            if (from < 0 || to < 0 || to >= order.length) return;
            order = moveItem(order, from, to);
            renderList(optionIndex);
            announce(`«${options[optionIndex]}» — позиция ${to + 1} из ${count}`);
        }

        function showResult(correctOrder) {
            if (destroyed) return;
            cancelDrag(true);
            locked = true;
            resultShown = true;
            const solution = normalizeOrder(correctOrder, count);
            const ok = isCorrectOrder(order, solution);
            list.querySelectorAll('.order-slot').forEach((slot, position) => {
                const chip = slot.querySelector('.order-chip');
                if (chip) chip.disabled = true;
                const correctHere = order[position] === solution[position];
                slot.classList.toggle('is-correct', correctHere);
                slot.classList.toggle('is-wrong', !correctHere);
            });
            status.textContent = '';
            feedback.textContent = '';
            feedback.className = `order-feedback ${ok ? 'is-ok' : 'is-bad'}`;
            if (ok) {
                feedback.textContent = 'Порядок верный.';
                return;
            }
            const title = document.createElement('strong');
            title.textContent = 'Правильный порядок:';
            const answer = document.createElement('ol');
            answer.className = 'order-solution';
            solution.forEach(optionIndex => {
                const item = document.createElement('li');
                item.textContent = options[optionIndex];
                answer.appendChild(item);
            });
            feedback.append(title, answer);
        }

        function getOrder() {
            return order.slice();
        }

        function destroy() {
            if (destroyed) return;
            cancelDrag(false);
            destroyed = true;
            container.innerHTML = '';
        }

        renderList();
        if (locked && Array.isArray(config.correctOrder)) showResult(config.correctOrder);

        return {getOrder, showResult, destroy};
    }

    return {normalizeOrder, moveItem, isCorrectOrder, create};
})();

if (typeof module !== 'undefined' && module.exports) module.exports = OrderingWidget;
