var KeywordInput = {
    library: null,

    load: function (url) {
        if (!this.library) {
            this.library = new Promise(function (resolve, reject) {
                var script = document.createElement('script');
                script.src = url;
                script.onload = resolve;
                script.onerror = reject;
                document.head.appendChild(script);
            });
        }
        return this.library;
    },

    classify: function (term) {
        var iri = encodeURIComponent(encodeURIComponent(term.iri));
        var controller = new AbortController();
        var timeout = setTimeout(function () { controller.abort(); }, 10000);
        return fetch('https://api.terminology.tib.eu/api/v2/ontologies/edam/entities/' + iri, { signal: controller.signal })
            .then(function (response) {
                if (!response.ok) throw new Error('Entity lookup failed');
                return response.json();
            }).then(function (entity) {
                var ancestors = entity.hierarchicalAncestor || [];
                if (ancestors.includes('http://edamontology.org/topic_0003')) return 'scientific_topic_uris';
                if (ancestors.includes('http://edamontology.org/operation_0004')) return 'operation_uris';
                return 'keywords';
            }).finally(function () { clearTimeout(timeout); });
    },

    addTerm: function (element, term, field) {
        var prefix = element.dataset.prefix.replace(/\[keywords\]$/, '[' + field + ']');
        var group = $(element).closest('form').find('[data-role="autocompleter-group"]').filter(function () {
            return this.dataset.prefix === prefix;
        });
        if (!group.length) return false;

        var list = group.find('[data-role="autocompleter-list"]');
        if (!list.find('input').filter(function () { return this.value === term.iri; }).length) {
            var object = { item: { uri: term.iri, preferred_label: term.label }, prefix: prefix };
            list.append(HandlebarsTemplates['autocompleter/term'](object));
            list[0].dispatchEvent(new CustomEvent('autocompleters:added', { bubbles: true, detail: { object: object } }));
        }
        return true;
    },

    addKeyword: function (element, term) {
        var list = $(element).find('[data-role="keyword-list"]');
        if (list.find('input').filter(function () { return this.value === term.label; }).length) return;
        var item = $('<li>').appendTo(list);
        $('<input>', { type: 'hidden', name: element.dataset.prefix + '[]', value: term.label }).appendTo(item);
        item.append(document.createTextNode(term.label));
        $('<a>', { href: '#', class: 'delete-list-item btn btn-icon', 'aria-label': 'Remove keyword' })
            .append($('<i>', { class: 'icon cross-icon icon-sm icon-greyscale' })).appendTo(item);
    },

    clearSelection: function (widget, term) {
        var input = widget.querySelector('input[role="combobox"]');
        if (input && input.value && input.value !== term.label) return;
        var clear = widget.querySelector('button[aria-label="Clear input"]');
        if (clear) clear.click();
    },

    initialize: function (element) {
        var widget = element.querySelector('[data-role="keyword-widget"]');
        if (widget.dataset.initialized) return;
        widget.dataset.initialized = 'true';
        var revision = 0;
        var status = element.querySelector('[data-role="keyword-status"]');

        ts4nfdiWidgets.createAutocomplete({
            api: 'https://api.terminology.tib.eu/api/',
            parameter: 'ontology=edam',
            allowCustomTerms: true,
            singleSelection: true,
            hasShortSelectedLabel: true,
            placeholder: 'Find a term to add',
            selectionChangedEvent: function (selected) {
                var current = ++revision;
                var term = selected[0];
                delete element.dataset.classificationError;
                if (!term || !term.label) {
                    delete element.dataset.classifying;
                    status.textContent = '';
                    return;
                }
                element.dataset.classifying = 'true';
                status.textContent = term.iri ? 'Checking selected term…' : '';

                (term.iri ? KeywordInput.classify(term) : Promise.resolve('keywords')).then(function (field) {
                    if (current !== revision || !document.documentElement.contains(widget)) return;
                    if (field === 'keywords' || !KeywordInput.addTerm(element, term, field)) {
                        KeywordInput.addKeyword(element, term);
                        field = 'keywords';
                    } else {
                        $(element).find('[data-role="keyword-list"] input').filter(function () {
                            return this.value === term.label;
                        }).closest('li').remove();
                        KeywordInput.clearSelection(widget, term);
                    }
                    delete element.dataset.classifying;
                    status.textContent = 'Added to ' + (field === 'scientific_topic_uris' ? 'scientific topics' : field === 'operation_uris' ? 'operations' : 'keywords') + '.';
                }).catch(function () {
                    if (current !== revision || !document.documentElement.contains(widget)) return;
                    delete element.dataset.classifying;
                    element.dataset.classificationError = 'true';
                    status.textContent = 'Could not check the selected term. Remove it and select it again before saving.';
                });
            }
        }, widget);
    }
};

document.addEventListener('turbolinks:load', function () {
    if (document.querySelector('[data-role="keyword-input"]')) document.body.dataset.turbolinks = 'false';
    $('[data-role="keyword-input"]').each(function () {
        var element = this;
        KeywordInput.load(element.dataset.widgetUrl).then(function () {
            if (document.documentElement.contains(element)) KeywordInput.initialize(element);
        });
    });
});

document.addEventListener('submit', function (event) {
    var pending = event.target.querySelector('[data-role="keyword-input"][data-classifying="true"], [data-role="keyword-input"][data-classification-error="true"]');
    if (pending) {
        event.preventDefault();
        event.stopImmediatePropagation();
        pending.querySelector('[data-role="keyword-status"]').focus();
    }
}, true);

